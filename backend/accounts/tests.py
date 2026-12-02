from datetime import timedelta

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.db import IntegrityError
from django.test import TestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework_simplejwt.tokens import RefreshToken

from .admin import UserAdmin

User = get_user_model()


class CustomUserModelTests(TestCase):
    """Tests for the custom email-based User model and UserManager."""

    def test_create_user_normalizes_email_and_hashes_password(self):
        raw_password = 'StrongPassword123!'
        user = User.objects.create_user(
            email='  John.Doe@EXAMPLE.COM  ',
            password=raw_password,
            first_name='John',
            last_name='Doe',
        )

        self.assertEqual(user.email, 'john.doe@example.com')
        self.assertTrue(user.check_password(raw_password))
        self.assertNotEqual(user.password, raw_password)
        self.assertTrue(user.is_active)
        self.assertFalse(user.is_staff)
        self.assertFalse(user.is_superuser)
        self.assertIsNone(getattr(user, 'username', None))
        self.assertEqual(str(user), 'john.doe@example.com')

    def test_create_user_requires_email(self):
        with self.assertRaises(ValueError):
            User.objects.create_user(email='', password='StrongPassword123!')

    def test_unique_email_enforced(self):
        User.objects.create_user(
            email='unique@example.com',
            password='StrongPassword123!',
        )
        with self.assertRaises(IntegrityError):
            User.objects.create_user(
                email='UNIQUE@example.com',
                password='StrongPassword123!',
            )

    def test_create_superuser_sets_admin_flags(self):
        superuser = User.objects.create_superuser(
            email='Admin@EXAMPLE.COM',
            password='AdminPassword123!',
        )

        self.assertEqual(superuser.email, 'admin@example.com')
        self.assertTrue(superuser.is_staff)
        self.assertTrue(superuser.is_superuser)
        self.assertTrue(superuser.is_active)
        self.assertTrue(superuser.check_password('AdminPassword123!'))

    def test_create_superuser_rejects_invalid_flags(self):
        with self.assertRaises(ValueError):
            User.objects.create_superuser(
                email='admin1@example.com',
                password='AdminPassword123!',
                is_staff=False,
            )
        with self.assertRaises(ValueError):
            User.objects.create_superuser(
                email='admin2@example.com',
                password='AdminPassword123!',
                is_superuser=False,
            )

    def test_user_registered_in_admin(self):
        self.assertIn(User, admin.site._registry)
        self.assertIsInstance(admin.site._registry[User], UserAdmin)


class UserRegistrationAPITests(APITestCase):
    """Tests for POST /api/auth/register/."""

    def setUp(self):
        self.url = reverse('accounts:register')
        self.valid_payload = {
            'email': '  New.User@Example.COM ',
            'first_name': 'Jane',
            'last_name': 'Doe',
            'password': 'StrongPassword123!',
            'password_confirm': 'StrongPassword123!',
        }

    def test_registration_success(self):
        response = self.client.post(self.url, self.valid_payload, format='json')

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['message'], 'User registered successfully.')
        self.assertEqual(response.data['user']['email'], 'new.user@example.com')
        self.assertEqual(response.data['user']['first_name'], 'Jane')
        self.assertEqual(response.data['user']['last_name'], 'Doe')
        self.assertNotIn('password', response.data['user'])
        self.assertNotIn('password_confirm', response.data['user'])
        self.assertNotIn('tokens', response.data)

        user = User.objects.get(email='new.user@example.com')
        self.assertTrue(user.check_password('StrongPassword123!'))

    def test_registration_rejects_duplicate_email(self):
        User.objects.create_user(
            email='new.user@example.com',
            password='StrongPassword123!',
            first_name='Existing',
            last_name='User',
        )

        response = self.client.post(self.url, self.valid_payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('email', response.data)

    def test_registration_rejects_invalid_email(self):
        payload = {**self.valid_payload, 'email': 'not-an-email'}
        response = self.client.post(self.url, payload, format='json')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('email', response.data)

    def test_registration_rejects_missing_required_fields(self):
        response = self.client.post(self.url, {}, format='json')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        for field in ('email', 'first_name', 'last_name', 'password', 'password_confirm'):
            self.assertIn(field, response.data)

    def test_registration_rejects_password_mismatch(self):
        payload = {**self.valid_payload, 'password_confirm': 'DifferentPassword123!'}
        response = self.client.post(self.url, payload, format='json')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('password_confirm', response.data)

    def test_registration_rejects_weak_password(self):
        payload = {
            **self.valid_payload,
            'password': '123',
            'password_confirm': '123',
        }
        response = self.client.post(self.url, payload, format='json')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('password', response.data)


class UserLoginAPITests(APITestCase):
    """Tests for POST /api/auth/login/."""

    def setUp(self):
        self.url = reverse('accounts:login')
        self.password = 'StrongPassword123!'
        self.user = User.objects.create_user(
            email='john@example.com',
            password=self.password,
            first_name='John',
            last_name='Doe',
        )

    def test_login_success_returns_user_and_tokens(self):
        response = self.client.post(
            self.url,
            {'email': 'John@EXAMPLE.com', 'password': self.password},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['message'], 'Login successful.')
        self.assertEqual(response.data['user']['id'], self.user.id)
        self.assertEqual(response.data['user']['email'], 'john@example.com')
        self.assertEqual(response.data['user']['first_name'], 'John')
        self.assertEqual(response.data['user']['last_name'], 'Doe')
        self.assertNotIn('password', response.data['user'])
        self.assertIn('access', response.data['tokens'])
        self.assertIn('refresh', response.data['tokens'])

    def test_login_rejects_invalid_password(self):
        response = self.client.post(
            self.url,
            {'email': 'john@example.com', 'password': 'WrongPassword123!'},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertNotIn('tokens', response.data)

    def test_login_rejects_unknown_email(self):
        response = self.client.post(
            self.url,
            {'email': 'unknown@example.com', 'password': self.password},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertNotIn('tokens', response.data)

    def test_login_rejects_inactive_user(self):
        self.user.is_active = False
        self.user.save(update_fields=['is_active'])

        response = self.client.post(
            self.url,
            {'email': 'john@example.com', 'password': self.password},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertNotIn('tokens', response.data)


class TokenRefreshAPITests(APITestCase):
    """Tests for POST /api/auth/token/refresh/."""

    def setUp(self):
        self.url = reverse('accounts:token-refresh')
        self.user = User.objects.create_user(
            email='refresh@example.com',
            password='StrongPassword123!',
            first_name='Refresh',
            last_name='User',
        )

    def test_token_refresh_success_and_rotates_token(self):
        refresh = RefreshToken.for_user(self.user)
        old_refresh = str(refresh)

        response = self.client.post(
            self.url,
            {'refresh': old_refresh},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn('access', response.data)
        self.assertIn('refresh', response.data)
        self.assertNotEqual(response.data['refresh'], old_refresh)

        # Old refresh token must now be blacklisted after rotation
        reuse_response = self.client.post(
            self.url,
            {'refresh': old_refresh},
            format='json',
        )
        self.assertEqual(reuse_response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_token_refresh_rejects_invalid_token(self):
        response = self.client.post(
            self.url,
            {'refresh': 'invalid.jwt.token'},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_token_refresh_rejects_expired_token(self):
        refresh = RefreshToken.for_user(self.user)
        refresh.set_exp(lifetime=-timedelta(minutes=5))

        response = self.client.post(
            self.url,
            {'refresh': str(refresh)},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_token_refresh_rejects_blacklisted_token(self):
        refresh = RefreshToken.for_user(self.user)
        refresh.blacklist()

        response = self.client.post(
            self.url,
            {'refresh': str(refresh)},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)


class UserLogoutAPITests(APITestCase):
    """Tests for POST /api/auth/logout/."""

    def setUp(self):
        self.url = reverse('accounts:logout')
        self.refresh_url = reverse('accounts:token-refresh')
        self.user = User.objects.create_user(
            email='logout@example.com',
            password='StrongPassword123!',
            first_name='Logout',
            last_name='User',
        )
        self.other_user = User.objects.create_user(
            email='other@example.com',
            password='StrongPassword123!',
            first_name='Other',
            last_name='User',
        )

    def test_logout_blacklists_refresh_token(self):
        refresh = RefreshToken.for_user(self.user)
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {refresh.access_token}')

        response = self.client.post(
            self.url,
            {'refresh': str(refresh)},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['message'], 'Logout successful.')

        # Blacklisted token can no longer be refreshed or logged out again
        refresh_response = self.client.post(
            self.refresh_url,
            {'refresh': str(refresh)},
            format='json',
        )
        self.assertEqual(refresh_response.status_code, status.HTTP_401_UNAUTHORIZED)

        second_logout = self.client.post(
            self.url,
            {'refresh': str(refresh)},
            format='json',
        )
        self.assertEqual(second_logout.status_code, status.HTTP_400_BAD_REQUEST)

    def test_logout_rejects_invalid_refresh_token(self):
        refresh = RefreshToken.for_user(self.user)
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {refresh.access_token}')

        response = self.client.post(
            self.url,
            {'refresh': 'not-a-valid-token'},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('refresh', response.data)

    def test_logout_rejects_other_users_refresh_token(self):
        user_refresh = RefreshToken.for_user(self.user)
        other_refresh = RefreshToken.for_user(self.other_user)
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {user_refresh.access_token}')

        response = self.client.post(
            self.url,
            {'refresh': str(other_refresh)},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('refresh', response.data)

    def test_logout_requires_authentication(self):
        refresh = RefreshToken.for_user(self.user)
        response = self.client.post(
            self.url,
            {'refresh': str(refresh)},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)


class UserProfileAPITests(APITestCase):
    """Tests for GET and PATCH /api/auth/profile/."""

    def setUp(self):
        self.url = reverse('accounts:profile')
        self.user = User.objects.create_user(
            email='profile@example.com',
            password='StrongPassword123!',
            first_name='Alice',
            last_name='Smith',
        )
        self.other_user = User.objects.create_user(
            email='another@example.com',
            password='StrongPassword123!',
            first_name='Bob',
            last_name='Jones',
        )

    def _authenticate(self, user):
        refresh = RefreshToken.for_user(user)
        self.client.credentials(HTTP_AUTHORIZATION=f'Bearer {refresh.access_token}')

    def test_get_profile_authenticated(self):
        self._authenticate(self.user)
        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['id'], self.user.id)
        self.assertEqual(response.data['email'], 'profile@example.com')
        self.assertEqual(response.data['first_name'], 'Alice')
        self.assertEqual(response.data['last_name'], 'Smith')
        self.assertIn('date_joined', response.data)
        self.assertNotIn('password', response.data)

    def test_get_profile_unauthenticated_rejected(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_patch_profile_updates_allowed_fields(self):
        self._authenticate(self.user)
        response = self.client.patch(
            self.url,
            {'first_name': 'Alicia', 'last_name': 'Johnson'},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['first_name'], 'Alicia')
        self.assertEqual(response.data['last_name'], 'Johnson')

        self.user.refresh_from_db()
        self.assertEqual(self.user.first_name, 'Alicia')
        self.assertEqual(self.user.last_name, 'Johnson')

    def test_patch_profile_rejects_restricted_and_unexpected_fields(self):
        self._authenticate(self.user)
        restricted_payloads = [
            {'email': 'hacked@example.com'},
            {'is_staff': True},
            {'is_superuser': True},
            {'is_active': False},
            {'password': 'NewPassword123!'},
            {'id': self.other_user.id},
            {'unexpected_field': 'value'},
        ]

        for payload in restricted_payloads:
            response = self.client.patch(self.url, payload, format='json')
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

        self.user.refresh_from_db()
        self.assertEqual(self.user.email, 'profile@example.com')
        self.assertFalse(self.user.is_staff)
        self.assertFalse(self.user.is_superuser)
        self.assertTrue(self.user.is_active)

    def test_user_cannot_access_or_modify_another_users_profile(self):
        self._authenticate(self.user)

        get_response = self.client.get(f'{self.url}?user_id={self.other_user.id}')
        self.assertEqual(get_response.status_code, status.HTTP_200_OK)
        self.assertEqual(get_response.data['id'], self.user.id)
        self.assertEqual(get_response.data['email'], self.user.email)

        patch_response = self.client.patch(
            f'{self.url}?user_id={self.other_user.id}',
            {'first_name': 'UpdatedSelf'},
            format='json',
        )
        self.assertEqual(patch_response.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_response.data['id'], self.user.id)

        self.other_user.refresh_from_db()
        self.assertEqual(self.other_user.first_name, 'Bob')

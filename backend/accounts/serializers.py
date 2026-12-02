from collections.abc import Mapping

from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.models import update_last_login
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers
from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
from rest_framework_simplejwt.serializers import (
    TokenRefreshSerializer as BaseTokenRefreshSerializer,
)
from rest_framework_simplejwt.settings import api_settings
from rest_framework_simplejwt.tokens import RefreshToken

from .managers import UserManager

User = get_user_model()


class UserSummarySerializer(serializers.ModelSerializer):
    """Safe user representation for registration and login responses."""

    class Meta:
        model = User
        fields = ('id', 'email', 'first_name', 'last_name', 'is_staff')
        read_only_fields = fields


class UserRegistrationSerializer(serializers.ModelSerializer):
    """Validates registration input and creates a new user account."""

    email = serializers.EmailField(required=True)
    first_name = serializers.CharField(required=True, allow_blank=False, max_length=150)
    last_name = serializers.CharField(required=True, allow_blank=False, max_length=150)
    password = serializers.CharField(
        write_only=True,
        required=True,
        trim_whitespace=False,
        style={'input_type': 'password'},
    )
    password_confirm = serializers.CharField(
        write_only=True,
        required=True,
        trim_whitespace=False,
        style={'input_type': 'password'},
    )

    class Meta:
        model = User
        fields = (
            'id',
            'email',
            'first_name',
            'last_name',
            'password',
            'password_confirm',
        )
        read_only_fields = ('id',)

    def validate_email(self, value):
        normalized_email = UserManager.normalize_email(value)
        if User.objects.filter(email__iexact=normalized_email).exists():
            raise serializers.ValidationError('A user with this email already exists.')
        return normalized_email

    def validate(self, attrs):
        password = attrs.get('password')
        password_confirm = attrs.get('password_confirm')

        if password != password_confirm:
            raise serializers.ValidationError(
                {'password_confirm': 'Passwords do not match.'}
            )

        candidate_user = User(
            email=attrs.get('email', ''),
            first_name=attrs.get('first_name', ''),
            last_name=attrs.get('last_name', ''),
        )
        try:
            validate_password(password, user=candidate_user)
        except DjangoValidationError as exc:
            raise serializers.ValidationError({'password': list(exc.messages)})

        return attrs

    def create(self, validated_data):
        validated_data.pop('password_confirm', None)
        return User.objects.create_user(
            email=validated_data['email'],
            password=validated_data['password'],
            first_name=validated_data['first_name'],
            last_name=validated_data['last_name'],
        )


class UserLoginSerializer(serializers.Serializer):
    """Validates login credentials and generates JWT tokens."""

    email = serializers.EmailField(required=True)
    password = serializers.CharField(
        write_only=True,
        required=True,
        trim_whitespace=False,
        style={'input_type': 'password'},
    )

    def validate(self, attrs):
        email = UserManager.normalize_email(attrs.get('email'))
        password = attrs.get('password')

        user = authenticate(
            request=self.context.get('request'),
            email=email,
            password=password,
        )

        if user is None or not user.is_active:
            raise serializers.ValidationError('Invalid email or password.')

        update_last_login(None, user)
        refresh = RefreshToken.for_user(user)

        return {
            'user': user,
            'tokens': {
                'access': str(refresh.access_token),
                'refresh': str(refresh),
            },
        }


class TokenRefreshSerializer(BaseTokenRefreshSerializer):
    """Wraps SimpleJWT TokenRefreshSerializer so TokenError maps to InvalidToken."""

    def validate(self, attrs):
        try:
            return super().validate(attrs)
        except (TokenError, User.DoesNotExist) as exc:
            raise InvalidToken(str(exc)) from exc


class LogoutSerializer(serializers.Serializer):
    """Validates and blacklists a refresh token on logout."""

    refresh = serializers.CharField(required=True, allow_blank=False)

    def validate(self, attrs):
        raw_token = attrs.get('refresh')
        try:
            token = RefreshToken(raw_token)
        except TokenError as exc:
            raise serializers.ValidationError(
                {'refresh': 'Token is invalid or already blacklisted.'}
            ) from exc

        request = self.context.get('request')
        token_user_id = token.payload.get(api_settings.USER_ID_CLAIM)
        if request and str(token_user_id) != str(getattr(request.user, api_settings.USER_ID_FIELD, None)):
            raise serializers.ValidationError(
                {'refresh': 'Token does not belong to the authenticated user.'}
            )

        self._token = token
        return attrs

    def save(self, **kwargs):
        try:
            self._token.blacklist()
        except TokenError as exc:
            raise serializers.ValidationError(
                {'refresh': 'Token is invalid or already blacklisted.'}
            ) from exc


class UserProfileSerializer(serializers.ModelSerializer):
    """Retrieves and updates the authenticated user's profile."""

    ALLOWED_UPDATE_FIELDS = frozenset({'first_name', 'last_name'})

    class Meta:
        model = User
        fields = ('id', 'email', 'first_name', 'last_name', 'is_staff', 'date_joined')
        read_only_fields = ('id', 'email', 'is_staff', 'date_joined')
        extra_kwargs = {
            'first_name': {'allow_blank': False, 'max_length': 150},
            'last_name': {'allow_blank': False, 'max_length': 150},
        }

    def validate(self, attrs):
        if self.instance is not None and isinstance(self.initial_data, Mapping):
            unexpected_fields = set(self.initial_data.keys()) - self.ALLOWED_UPDATE_FIELDS
            if unexpected_fields:
                raise serializers.ValidationError(
                    {
                        field: 'This field cannot be updated or is not allowed.'
                        for field in sorted(unexpected_fields)
                    }
                )
        return attrs

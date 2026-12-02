import { Navigate, Outlet, useLocation } from 'react-router-dom';

import Spinner from '../components/common/Spinner';
import { useAuth } from '../hooks/useAuth';

export default function PublicRoute() {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <Spinner fullScreen label="Loading CareerMind AI..." />;
  }

  if (isAuthenticated) {
    const rawDestination = location.state?.from?.pathname;
    const destination =
      typeof rawDestination === 'string' &&
      rawDestination.startsWith('/') &&
      !rawDestination.startsWith('//')
        ? rawDestination
        : '/dashboard';
    return <Navigate to={destination} replace />;
  }

  return <Outlet />;
}

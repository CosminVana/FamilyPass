import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router';

import { useKeyRingUnlocked } from '~/hooks/useKeyRingUnlocked';
import { RETURN_TO_PARAM, returnToSearch, safeReturnTo, useReturnTo } from '~/hooks/useReturnTo';
import { useAppStateSelector } from '~/store';

const useLoginRedirect = (keepCurrentPage: boolean) => {
  const { pathname, search } = useLocation();
  const [searchParams] = useSearchParams();
  const carried = searchParams.get(RETURN_TO_PARAM);

  if (keepCurrentPage) return `/login${returnToSearch(pathname, search)}`;
  return carried ? `/login${returnToSearch(safeReturnTo(carried))}` : '/login';
};

type PublicRouteProps = {
  allowSignedIn?: boolean;
};

export const PublicRoute = ({ allowSignedIn = false }: PublicRouteProps) => {
  const status = useAppStateSelector((state) => state.auth.status);
  const returnTo = useReturnTo();

  if (status === 'signedIn' && !allowSignedIn) return <Navigate replace to={returnTo} />;
  return <Outlet />;
};

type SignedInRouteProps = {
  leaveWhenUnlocked?: boolean;
};

export const SignedInRoute = ({ leaveWhenUnlocked = false }: SignedInRouteProps) => {
  const status = useAppStateSelector((state) => state.auth.status);
  const unlocked = useKeyRingUnlocked();
  const returnTo = useReturnTo();
  const login = useLoginRedirect(false);

  if (status !== 'signedIn') return <Navigate replace to={login} />;
  if (leaveWhenUnlocked && unlocked) return <Navigate replace to={returnTo} />;
  return <Outlet />;
};

export const UnlockedRoute = () => {
  const status = useAppStateSelector((state) => state.auth.status);
  const unlocked = useKeyRingUnlocked();
  const { pathname, search } = useLocation();
  const login = useLoginRedirect(true);

  if (status !== 'signedIn') return <Navigate replace to={login} />;
  if (!unlocked) return <Navigate replace to={`/unlock${returnToSearch(pathname, search)}`} />;
  return <Outlet />;
};

import { createBrowserRouter, RouterProvider } from 'react-router';

import { AppRoutes } from './AppRoutes';
import { StepUpDialog } from './features/StepUpDialog';
import { moveLinkValuesOutOfAddress } from './security/linkValues';

const Root = () => (
  <>
    <AppRoutes />
    <StepUpDialog />
  </>
);

moveLinkValuesOutOfAddress();

const router = createBrowserRouter([{ path: '*', element: <Root /> }]);

export const App = () => <RouterProvider router={router} />;

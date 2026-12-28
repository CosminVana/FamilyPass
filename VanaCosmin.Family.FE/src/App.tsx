import { createBrowserRouter, RouterProvider } from 'react-router';

import { AppRoutes } from './AppRoutes';
import { StepUpDialog } from './features/StepUpDialog';

const Root = () => (
  <>
    <AppRoutes />
    <StepUpDialog />
  </>
);

const router = createBrowserRouter([{ path: '*', element: <Root /> }]);

export const App = () => <RouterProvider router={router} />;

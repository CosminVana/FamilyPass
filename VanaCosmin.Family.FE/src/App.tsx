import { createBrowserRouter, RouterProvider } from 'react-router';

import { AppRoutes } from './AppRoutes';
import { ClipboardNotice } from './features/ClipboardNotice';
import { StepUpDialog } from './features/StepUpDialog';
import { moveLinkValuesOutOfAddress } from './security/linkValues';

const Root = () => (
  <>
    <AppRoutes />
    <StepUpDialog />
    <ClipboardNotice />
  </>
);

moveLinkValuesOutOfAddress();

const router = createBrowserRouter([{ path: '*', element: <Root /> }]);

export const App = () => <RouterProvider router={router} />;

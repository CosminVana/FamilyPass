import {
  createListenerMiddleware,
  isRejectedWithValue,
  type PayloadAction,
  type UnknownAction,
} from '@reduxjs/toolkit';

import { resetAuth } from './slice';

const isAsyncThunkAction = (
  action: unknown,
): action is PayloadAction<
  void | {
    data?: unknown;
  },
  string,
  {
    baseQueryMeta?: {
      response?: Response;
    };
    arg?: {
      endpointName?: string;
    };
  }
> =>
  !!action &&
  typeof action === 'object' &&
  'meta' in action &&
  'type' in action &&
  typeof action.meta === 'object' &&
  !!action.meta &&
  'baseQueryMeta' in action.meta;

export const authMiddleware = createListenerMiddleware();

authMiddleware.startListening({
  predicate: (action: UnknownAction) => isAsyncThunkAction(action) && isRejectedWithValue(action),
  effect: (action: UnknownAction, api) => {
    if (!isAsyncThunkAction(action)) {
      return;
    }

    const { status } = action.meta?.baseQueryMeta?.response ?? {};

    if (status === 401 && action.meta.arg?.endpointName !== 'login') {
      api.dispatch(resetAuth());
    }

    if (status && [400, 404, 500].includes(status)) {
      console.error(action.payload?.data);
    }
  },
});

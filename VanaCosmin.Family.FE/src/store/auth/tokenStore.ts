let accessToken: string | null = null;
let endedSessions = 0;

export const getAccessToken = () => accessToken;

export const setAccessToken = (token: string | null) => {
  accessToken = token;
};

export const forgetSession = () => {
  accessToken = null;
  endedSessions += 1;
};

export const watchSession = (): (() => boolean) => {
  const ended = endedSessions;
  return () => ended === endedSessions;
};

const { VITE_API_BASE_URL: API_PATH, DEV: DEV } = import.meta.env;

const API_MOCK_ENABLE: boolean = import.meta.env.VITE_API_MOCK_ENABLE === 'true';

export { API_MOCK_ENABLE, API_PATH, DEV };

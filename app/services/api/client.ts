import xior from 'xior';

// @ts-ignore
export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

const api = xior.create({
    baseURL: API_BASE_URL,
    timeout: 30000,
    headers: {
        'Content-Type': 'application/json',
    },
});

api.interceptors.response.use(
    (response) => response,
    (error) => {
        if (error.response?.status === 429) {
            console.error('Rate limit exceeded');
        }
        return Promise.reject(error);
    }
);

export default api;

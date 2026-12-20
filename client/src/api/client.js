import axios from 'axios';

const api = axios.create({
  baseURL: '/api',
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json'
  }
});

api.interceptors.request.use((config) => {
  const adminSecret = localStorage.getItem('admin_secret');
  if (adminSecret) {
    config.headers.Authorization = `Bearer ${adminSecret}`;
  }
  return config;
});

// Depuis la mise derrière authentification des lectures (GET), une réponse
// 401 signifie que le jeton est absent, périmé ou invalide. On le signale
// à l'interface pour qu'elle propose la connexion Admin au lieu d'afficher
// une erreur de chargement générique.
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      window.dispatchEvent(new CustomEvent('auth:required'));
    }
    return Promise.reject(error);
  }
);

export default api;

# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

## Backend configuration

Set `VITE_APP_BACKEND_URI` in the client environment to the backend origin (for example, `http://localhost:8000`). All frontend API requests use this value as their base URL. Configure the same variable in the deployment environment.

Google sign-in uses Google's Identity Services. Set `VITE_GOOGLE_CLIENT_ID` in
the client `.env` file and `GOOGLE_CLIENT_ID` in the server `.env` file to the
same Google OAuth web client ID. The backend verifies the ID token and its
verified email before looking up or creating the user account.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.

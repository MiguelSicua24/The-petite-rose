# The Petite Rose — Colombian Floral Studio

App web en React + Vite + Tailwind CSS (v3), con arquitectura MVC y Clean Code.
Toda la lógica está en `src/App.jsx`, dividida y comentada en 4 capas:
Modelo, Repositorio, Controladores (hooks) y Vistas.

## Pasos en Visual Studio Code

1. Instala Node.js LTS desde https://nodejs.org (verifica con `node -v`).
2. Descomprime `the-petite-rose.zip` y en VS Code: Archivo > Abrir carpeta > `the-petite-rose`.
3. Abre la terminal (Ctrl + `) y ejecuta: `npm install`
4. Inicia el proyecto: `npm run dev`
5. Abre la dirección que aparece (normalmente http://localhost:5173).
6. Para publicar: `npm run build` (genera la carpeta `dist`).

## Personalizar
- Número de WhatsApp: constante `WHATSAPP_NUMBER` en `src/App.jsx`.
- Colores: `tailwind.config.js`.
- Fotos: en la pestaña Inventario, sube una imagen por cada arreglo.

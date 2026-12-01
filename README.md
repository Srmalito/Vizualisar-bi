# Visor BI Universal (.pbix, Excel y CSV)

Aplicación web para abrir y visualizar archivos **Power BI (`.pbix`)**, **Excel (`.xlsx` / `.xls`)** y **`.csv`** directamente en el navegador, con lienzo interactivo multipágina, gráficos, segmentadores, filtros cruzados e inspector del modelo de datos.

## Arquitectura

- **Backend (`backend/`)**: Python + FastAPI + `pbixray` + `pandas` + `openpyxl`
  - Para `.pbix`: extrae `Report/Layout`, temas, imágenes embebidas, tablas VertiPaq, relaciones, medidas DAX y Power Query (M).
  - Para `.xlsx` / `.xls` / `.csv`: perfila automáticamente fechas, métricas numéricas, IDs y dimensiones para generar un dashboard interactivo de 2 páginas por hoja.
- **Frontend (`frontend/`)**: React + TypeScript + Vite + Tailwind CSS + Recharts
  - Lienzo proporcional con controles de zoom, gráficos interactivos con filtrado cruzado, panel lateral de filtros activos y cajón **Modelo y Datos**.

---

## Ejecución local

### Opción rápida (Windows PowerShell)
```powershell
.\start.ps1
```

### Opción manual (2 terminales)
**1. Backend (puerto 8000):**
```powershell
cd backend
.\.venv\Scripts\uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

**2. Frontend (puerto 5173):**
```powershell
cd frontend
npm run dev
```

Abre `http://127.0.0.1:5173` en tu navegador.

---

## Despliegue en producción (Vercel + Render)

### 1. Sube este proyecto a GitHub
```powershell
git init
git add .
git commit -m "Initial commit: Visor BI (.pbix, Excel, CSV)"
git branch -M main
git remote add origin https://github.com/TU_USUARIO/TU_REPO.git
git push -u origin main
```

### 2. Despliega el Backend en Render (gratis)
1. Entra a [render.com](https://render.com) → **New +** → **Blueprint** (o **Web Service**).
2. Conecta tu repositorio de GitHub. Render detectará automáticamente `render.yaml` y `backend/Dockerfile`.
3. Cuando termine el deploy, copia la URL pública de tu backend (por ejemplo: `https://visor-bi-backend.onrender.com`).
4. Verifica que `https://visor-bi-backend.onrender.com/api/health` responda `{"status":"ok"}`.

> También puedes usar **Railway** apuntando al directorio `backend/` (detecta `backend/Dockerfile` automáticamente).

### 3. Despliega el Frontend en Vercel (gratis)
1. Entra a [vercel.com](https://vercel.com) → **Add New Project** → selecciona tu repositorio de GitHub.
2. En **Root Directory**, selecciona `frontend`.
3. En **Environment Variables**, agrega:
   - `VITE_API_URL` = `https://visor-bi-backend.onrender.com` *(sin barra `/` al final)*
4. Haz clic en **Deploy**.

### 4. (Opcional) Restringir CORS en producción
Una vez tengas tu dominio de Vercel (ej. `https://mi-visor-bi.vercel.app`), puedes actualizar la variable `ALLOWED_ORIGINS` en Render con esa URL en lugar de `*`.

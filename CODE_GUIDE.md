# Code Guide and Line Map

This is the current reference map for the updated MindScope project. Line numbers refer to the files in this package. When code changes, use the current VS Code line numbers because later edits can shift them.

## `main.py` — Python backend

| Lines | Purpose | What the code does |
|---|---|---|
| 1–15 | Imports | Loads FastAPI, Pydantic, pandas and joblib. |
| 18–42 | Paths and model feature order | Defines the model, CSV and frontend paths, plus the exact 12 input columns expected by the fitted pipeline. |
| 45–83 | Load and verify model/reference data | Loads the pickle and CSV once. Checks the preprocessor's input-column order and prepares the internal country grouping. The CSV is not sent to the website. |
| 86–130 | Pydantic schemas | `PredictionRequest` validates all 12 answers. Age input accepts 18–40; the API returns a short caveat for ages above 24. `PredictionResponse` defines the prediction JSON. |
| 133–153 | FastAPI app and country normalization | Creates the API, serves the `static` folder, and applies the country grouping needed by the model. |
| 156–179 | Website, favicon and health routes | Serves the homepage, avoids a missing favicon and reports whether the API/model/reference CSV loaded. |
| 182–219 | Prediction route | Maps validated answers to the exact training columns, creates a one-row DataFrame, calls `model.predict()` and returns the predicted score. |

### What Pydantic validates

The 12 request fields are in `PredictionRequest` at lines 90–124. It checks types, allowed categories, numeric limits and blank country input. The age field accepts 18–40, but the saved model was originally trained on ages 18–24; ages 25–40 receive a brief caution in the results page.

## `static/index.html` — page structure and visible text

| Lines | Purpose |
|---|---|
| 1–13 | Page metadata, fonts and stylesheet link. |
| 18–40 | Brand header and navigation. |
| 42–132 | Landing page, hero illustration, user-facing feature cards and “How it works”. No dataset statistics are displayed. |
| 134–335 | Assessment form: 12 one-at-a-time questions. Age slider accepts 18–40. Input `name` values must match `collectAnswers()` and the Pydantic schema. |
| 337–400 | Personal results page: score, the user's own profile and habit values, tailored suggestions, completion message and working actions. |
| 403–409 | Footer and JavaScript load. |

## `static/style.css` — colours, layout and design

| Lines | Purpose |
|---|---|
| 1–212 | Core palette, typography, landing hero, buttons and feature cards. |
| 213–255 | Legacy styles for the old dataset charts and “How it works” cards. Dataset-chart markup is no longer used by the updated page. |
| 256–328 | Assessment form, compact input controls and progress bar. |
| 329–393 | Existing score-card, profile-card, completion and result-action styles. |
| 394–502 | Footer, responsive rules, reduced-motion and print styles. |
| 504–631 | Assessment-specific compact layout. On laptop-sized screens it aims to fit one question within the viewport; on small screens, scrolling remains available so inputs are not clipped. |
| 633–768 | Personal habit bars, suggestion cards and age caveat styles. |
| 770–811 | Responsive refinements for laptop, tablet and phone widths. |

## `static/script.js` — interactions and API connection

| Lines | Purpose | What the code does |
|---|---|---|
| 1–18 | Element references and state | Gets the page elements and tracks the current question. |
| 20–55 | Screen navigation | Opens the landing page, assessment or results and toggles the compact assessment layout. |
| 57–131 | Question flow | Shows one question at a time, updates progress, validates the visible question and handles Back/Continue. |
| 133–148 | Slider values | Updates the value shown while the user moves a slider. |
| 150–184 | Build API payload | Reads all 12 answers and creates the JSON keys expected by FastAPI. |
| 186–222 | Send prediction request | Calls `POST /api/predict`, shows a loading state and handles validation/server errors. |
| 225–259 | Render the result header/profile | Displays the model score, any age caveat and the user's own profile. |
| 261–282 | Render the user's habits | Displays social-media hours, unlocks, study, physical activity and sleep using the user's values only. |
| 284–366 | Build personal suggestions | Creates small suggested next steps from the answers entered. These suggestions are rule-based, not model-generated or medical advice. |
| 369–394 | Result actions and startup | Implements Review answers, Print / Save snapshot, Start a new check-in and initial question setup. |

## `requirements.txt` — Python dependencies

The file pins package versions used for the API and model loading. Keep `scikit-learn==1.9.0` aligned with the notebook that saved the pickle.

## `model/` and `data/`

- `model/mental_health_model.pkl` contains the fitted preprocessing + Random Forest pipeline. The API does not retrain it.
- `data/Student Social Media And Mental Health Impact.csv` is used privately by the backend to recreate the country grouping from model training and to verify the reference data. Its statistics are not displayed on the website.

## Naming rule for future edits

Keep the API field names in `main.py`, the HTML `name` attributes in `index.html`, and the keys in `collectAnswers()` in `script.js` aligned. When adding or renaming an input, update all three places and test `POST /api/predict` before changing the visual design.

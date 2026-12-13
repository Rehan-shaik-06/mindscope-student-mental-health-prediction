"""FastAPI backend for the Student Mental Health Score Prediction demo.

The fitted scikit-learn pipeline is loaded once when the app starts. The
pipeline already contains the preprocessing steps used during training.
"""

from pathlib import Path
from typing import Literal

import joblib
import pandas as pd
from fastapi import FastAPI
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field, field_validator


# ---------------------------------------------------------------------------
# 1. File locations
# ---------------------------------------------------------------------------

BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "model" / "mental_health_model.pkl"
DATASET_PATH = BASE_DIR / "data" / "Student Social Media And Mental Health Impact.csv"
STATIC_DIR = BASE_DIR / "static"


# Keep the exact input order used when the model pipeline was trained.
MODEL_FEATURES = [
    "Study_Hours",
    "Age",
    "Avg_Daily_Usage_Hours",
    "Daily_Unlocks",
    "Physical_Activity_Hours",
    "Sleep_Hours_Per_Night",
    "Stress_Level",
    "Gender",
    "Academic_Level",
    "Most_Used_Platform",
    "Purpose_Of_Use",
    "Country",
]


# ---------------------------------------------------------------------------
# 2. Load the model and the internal country reference once
# ---------------------------------------------------------------------------

if not MODEL_PATH.is_file():
    raise FileNotFoundError(
        f"Model file not found: {MODEL_PATH}. Place mental_health_model.pkl "
        "inside the model folder."
    )

if not DATASET_PATH.is_file():
    raise FileNotFoundError(
        f"Dataset file not found: {DATASET_PATH}. Place the CSV inside the data folder."
    )

if not STATIC_DIR.is_dir():
    raise FileNotFoundError(f"Frontend folder not found: {STATIC_DIR}")

# IMPORTANT: scikit-learn must match the version used to create the pickle.
model = joblib.load(MODEL_PATH)
dataset = pd.read_csv(DATASET_PATH)

if dataset.empty or "Country" not in dataset.columns:
    raise RuntimeError("The country reference data is missing or empty.")

preprocessor = model.named_steps.get("preprocessor")
if preprocessor is None:
    raise RuntimeError("The saved model does not contain the expected 'preprocessor' step.")

saved_features = list(getattr(preprocessor, "feature_names_in_", []))
if saved_features != MODEL_FEATURES:
    raise RuntimeError(
        "The saved model's input columns do not match this API. "
        f"Expected {MODEL_FEATURES}; found {saved_features}."
    )

# Countries not among the ten most common training categories are mapped to
# the same 'other' bucket used during model training. The CSV stays backend-only.
TOP_COUNTRIES = set(dataset["Country"].value_counts().head(10).index.tolist())


# ---------------------------------------------------------------------------
# 3. Pydantic request and response schemas
# ---------------------------------------------------------------------------

class PredictionRequest(BaseModel):
    """The exact information the browser sends to /api/predict."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    age: int = Field(
        ge=18,
        le=40,
        description=(
            "Age in years; the API accepts ages 18–40. Estimates above age 24 "
            "are outside the model's original age range and should be interpreted cautiously."
        ),
    )
    gender: Literal["Male", "Female"]
    country: str = Field(min_length=2, max_length=60)
    academic_level: Literal["High School", "Undergraduate", "Graduate"]
    most_used_platform: Literal[
        "Facebook", "Instagram", "KakaoTalk", "LINE", "LinkedIn", "Snapchat",
        "TikTok", "Twitter", "VKontakte", "WeChat", "WhatsApp", "YouTube",
    ]
    purpose_of_use: Literal["Education", "Entertainment", "Networking", "News"]
    avg_daily_usage_hours: float = Field(ge=0, le=24)
    daily_unlocks: int = Field(ge=0, le=1000)
    study_hours: float = Field(ge=0, le=24)
    physical_activity_hours: float = Field(ge=0, le=24)
    sleep_hours_per_night: float = Field(ge=0, le=24)
    stress_level: Literal["Low", "Medium", "High", "Very High"]

    @field_validator("country")
    @classmethod
    def country_must_not_be_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Please enter or select a country.")
        return value


class PredictionResponse(BaseModel):
    predicted_mental_health_score: float
    score_scale: str
    age_caveat: str | None = None


# ---------------------------------------------------------------------------
# 4. FastAPI application and helper functions
# ---------------------------------------------------------------------------

app = FastAPI(
    title="Student Wellbeing Lab API",
    description=(
        "An educational machine-learning demo that estimates a score from "
        "student lifestyle and social-media inputs. It is not a clinical tool."
    ),
    version="1.1.0",
)

app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


def normalize_country(country: str) -> str:
    """Apply the country grouping used when the model was trained."""
    if country in TOP_COUNTRIES:
        return country
    return "other"


# ---------------------------------------------------------------------------
# 5. Routes
# ---------------------------------------------------------------------------

@app.get("/", include_in_schema=False)
def home() -> FileResponse:
    """Serve the website from FastAPI; no separate Live Server is required."""
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/favicon.ico", include_in_schema=False)
def favicon() -> Response:
    """Avoid a noisy missing-favicon 404 in the browser console."""
    return Response(status_code=204)


@app.get("/api/health")
def health_check() -> dict:
    """Confirm that the API, model and internal reference data are loaded."""
    return {
        "status": "ok",
        "model_loaded": model is not None,
        "dataset_loaded": not dataset.empty,
    }


@app.post("/api/predict", response_model=PredictionResponse)
def predict(request: PredictionRequest) -> PredictionResponse:
    """Validate one student's answers and pass them to the saved ML pipeline."""

    country_for_model = normalize_country(request.country)

    # Map browser-friendly field names to the exact model training columns.
    input_row = {
        "Study_Hours": request.study_hours,
        "Age": request.age,
        "Avg_Daily_Usage_Hours": request.avg_daily_usage_hours,
        "Daily_Unlocks": request.daily_unlocks,
        "Physical_Activity_Hours": request.physical_activity_hours,
        "Sleep_Hours_Per_Night": request.sleep_hours_per_night,
        "Stress_Level": request.stress_level,
        "Gender": request.gender,
        "Academic_Level": request.academic_level,
        "Most_Used_Platform": request.most_used_platform,
        "Purpose_Of_Use": request.purpose_of_use,
        "Country": country_for_model,
    }

    # The fitted pipeline expects a one-row DataFrame with these named columns.
    input_frame = pd.DataFrame([input_row], columns=MODEL_FEATURES)
    raw_prediction = float(model.predict(input_frame)[0])

    age_caveat = None
    if request.age > 24:
        age_caveat = (
            "Your age is outside the model's original age range. "
            "Treat this estimate as less certain."
        )

    return PredictionResponse(
        predicted_mental_health_score=round(raw_prediction, 2),
        score_scale="0–10",
        age_caveat=age_caveat,
    )

"use strict";

// Small helper for selecting elements without repeating document.getElementById.
const byId = (id) => document.getElementById(id);

const homeScreen = byId("homeScreen");
const assessmentScreen = byId("assessmentScreen");
const resultScreen = byId("resultScreen");
const assessmentForm = byId("assessmentForm");
const questionSteps = Array.from(document.querySelectorAll(".question-step"));
const nextButton = byId("nextButton");
const backButton = byId("backButton");
const formError = byId("formError");

let currentStep = 0;
let lastPayload = null;


// ---------------------------------------------------------------------------
// Screen navigation
// ---------------------------------------------------------------------------

function showScreen(screenName) {
  const screens = {
    home: homeScreen,
    assessment: assessmentScreen,
    result: resultScreen,
  };

  Object.entries(screens).forEach(([name, screen]) => {
    const isActive = name === screenName;
    screen.hidden = !isActive;
    screen.setAttribute("aria-hidden", String(!isActive));
  });

  document.body.classList.toggle("assessment-active", screenName === "assessment");
  document.body.classList.toggle("result-active", screenName === "result");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function startAssessment() {
  showScreen("assessment");
  setQuestion(0);
}

byId("startAssessment").addEventListener("click", startAssessment);
byId("navStart").addEventListener("click", startAssessment);
byId("brandHome").addEventListener("click", (event) => {
  event.preventDefault();
  showScreen("home");
});
byId("footerHome").addEventListener("click", (event) => {
  event.preventDefault();
  showScreen("home");
});


// ---------------------------------------------------------------------------
// One-question-at-a-time flow and progress bar
// ---------------------------------------------------------------------------

function setQuestion(index) {
  currentStep = Math.max(0, Math.min(index, questionSteps.length - 1));

  questionSteps.forEach((step, stepIndex) => {
    step.hidden = stepIndex !== currentStep;
  });

  const activeStep = questionSteps[currentStep];
  const category = activeStep.dataset.category || "YOUR CHECK-IN";
  const completedCount = currentStep + 1;
  const percent = Math.round((completedCount / questionSteps.length) * 100);

  byId("progressCategory").textContent = category;
  byId("progressCounter").innerHTML = `${String(completedCount).padStart(2, "0")} <i>/ ${questionSteps.length}</i>`;
  byId("progressFill").style.width = `${percent}%`;
  byId("progressBar").setAttribute("aria-valuenow", String(completedCount));
  byId("progressPercent").textContent = `${percent}% complete`;
  byId("progressHint").textContent = currentStep < 4
    ? "A few basics to begin"
    : currentStep < 8
      ? "Getting to know your digital habits"
      : "Almost there — your daily routine";

  backButton.disabled = currentStep === 0;
  nextButton.innerHTML = currentStep === questionSteps.length - 1
    ? 'Generate my estimate <span aria-hidden="true">✦</span>'
    : 'Continue <span aria-hidden="true">→</span>';

  formError.hidden = true;
  formError.textContent = "";
}

function validateCurrentQuestion() {
  const activeStep = questionSteps[currentStep];
  const invalidField = activeStep.querySelector(":invalid");

  if (!invalidField) {
    return true;
  }

  if (invalidField.type === "radio") {
    const groupName = invalidField.name;
    const radioGroup = activeStep.querySelectorAll(`input[type="radio"][name="${groupName}"]`);
    const firstRadio = radioGroup[0];
    firstRadio.focus();
    formError.textContent = "Please select one option before continuing.";
  } else {
    invalidField.focus();
    invalidField.reportValidity();
    formError.textContent = "Please enter a valid answer before continuing.";
  }

  formError.hidden = false;
  return false;
}

backButton.addEventListener("click", () => {
  if (currentStep > 0) setQuestion(currentStep - 1);
});

nextButton.addEventListener("click", async () => {
  if (!validateCurrentQuestion()) return;

  if (currentStep < questionSteps.length - 1) {
    setQuestion(currentStep + 1);
    return;
  }

  await requestPrediction();
});


// ---------------------------------------------------------------------------
// Live number labels for slider questions
// ---------------------------------------------------------------------------

document.querySelectorAll('input[type="range"][data-output]').forEach((slider) => {
  const output = document.querySelector(slider.dataset.output);
  const decimals = Number(slider.dataset.decimals || 0);

  const updateOutput = () => {
    output.textContent = Number(slider.value).toFixed(decimals);
  };

  slider.addEventListener("input", updateOutput);
  updateOutput();
});


// ---------------------------------------------------------------------------
// Build the JSON request expected by the Pydantic model in main.py
// ---------------------------------------------------------------------------

function selectedRadioValue(name) {
  return assessmentForm.querySelector(`input[name="${name}"]:checked`)?.value || "";
}

function collectAnswers() {
  return {
    age: Number(byId("age").value),
    gender: selectedRadioValue("gender"),
    country: byId("country").value,
    academic_level: selectedRadioValue("academic_level"),
    most_used_platform: selectedRadioValue("most_used_platform"),
    purpose_of_use: selectedRadioValue("purpose_of_use"),
    avg_daily_usage_hours: Number(byId("avgDailyUsage").value),
    daily_unlocks: Number(byId("dailyUnlocks").value),
    study_hours: Number(byId("studyHours").value),
    physical_activity_hours: Number(byId("activityHours").value),
    sleep_hours_per_night: Number(byId("sleepHours").value),
    stress_level: selectedRadioValue("stress_level"),
  };
}

function validationMessage(detail) {
  if (Array.isArray(detail)) {
    return detail.map((item) => {
      const field = Array.isArray(item.loc) ? item.loc.slice(1).join(" → ") : "Input";
      return `${field}: ${item.msg || "Please check this answer."}`;
    }).join(" ");
  }
  return typeof detail === "string" ? detail : "The server could not process these answers. Please check the fields and try again.";
}


// ---------------------------------------------------------------------------
// Call FastAPI; the backend validates the fields and predicts with the pickle
// ---------------------------------------------------------------------------

async function requestPrediction() {
  const payload = collectAnswers();
  lastPayload = payload;
  nextButton.disabled = true;
  backButton.disabled = true;
  nextButton.innerHTML = '<span class="button-spinner" aria-hidden="true"></span> Calculating…';
  formError.hidden = true;

  try {
    const response = await fetch("/api/predict", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const result = await response.json();
    if (!response.ok) {
      throw new Error(validationMessage(result.detail));
    }

    renderResults(result, payload);
    showScreen("result");
  } catch (error) {
    formError.textContent = error.message || "Could not connect to the prediction service. Check that the FastAPI server is running.";
    formError.hidden = false;
  } finally {
    nextButton.disabled = false;
    backButton.disabled = currentStep === 0;
    nextButton.innerHTML = currentStep === questionSteps.length - 1
      ? 'Generate my estimate <span aria-hidden="true">✦</span>'
      : 'Continue <span aria-hidden="true">→</span>';
  }
}


// ---------------------------------------------------------------------------
// Render results dashboard
// ---------------------------------------------------------------------------

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;",
  })[character]);
}

function renderResults(result, payload) {
  const score = Number(result.predicted_mental_health_score);
  const safeScore = Number.isFinite(score) ? score : 0;
  const gaugeScore = Math.max(0, Math.min(safeScore, 10));

  byId("scoreValue").textContent = safeScore.toFixed(2);
  byId("scoreRing").style.setProperty("--score-angle", `${gaugeScore * 36}deg`);

  const ageCaveat = byId("ageCaveat");
  ageCaveat.hidden = !result.age_caveat;
  ageCaveat.textContent = result.age_caveat || "";

  const profileItems = [
    `${payload.age} years`, payload.gender, payload.country,
    payload.academic_level, payload.most_used_platform,
    payload.purpose_of_use, `${payload.stress_level} stress`,
  ];
  byId("profileSummary").innerHTML = profileItems
    .map((item) => `<span class="profile-chip">${escapeHtml(item)}</span>`)
    .join("");

  renderPersonalHabits(payload);
  renderPersonalSuggestions(payload);
  renderScoreInterpretation(safeScore);
}

function renderPersonalHabits(payload) {
  const habits = [
    { label: "Social media", value: payload.avg_daily_usage_hours, max: 12, unit: "h / day", digits: 1 },
    { label: "Phone unlocks", value: payload.daily_unlocks, max: 300, unit: "times / day", digits: 0 },
    { label: "Study time", value: payload.study_hours, max: 12, unit: "h / day", digits: 1 },
    { label: "Physical activity", value: payload.physical_activity_hours, max: 8, unit: "h / day", digits: 1 },
    { label: "Sleep", value: payload.sleep_hours_per_night, max: 12, unit: "h / night", digits: 1 },
  ];

  byId("habitGrid").innerHTML = habits.map((habit) => {
    const value = Number(habit.value) || 0;
    const width = Math.max(0, Math.min((value / habit.max) * 100, 100));
    return `
      <article class="habit-tile">
        <div class="habit-label">${escapeHtml(habit.label)}</div>
        <div class="habit-value">${value.toFixed(habit.digits)} <small>${escapeHtml(habit.unit)}</small></div>
        <div class="habit-track" role="img" aria-label="${escapeHtml(habit.label)}: ${value.toFixed(habit.digits)} ${escapeHtml(habit.unit)}">
          <span style="width:${width}%"></span>
        </div>
      </article>`;
  }).join("");
}

function renderPersonalSuggestions(payload) {
  const suggestions = [];
  const socialHours = Number(payload.avg_daily_usage_hours);
  const unlocks = Number(payload.daily_unlocks);
  const activityHours = Number(payload.physical_activity_hours);
  const sleepHours = Number(payload.sleep_hours_per_night);
  const studyHours = Number(payload.study_hours);

  const screenTarget = socialHours >= 4.5
    ? Math.max(0, socialHours - 0.5)
    : socialHours;
  const unlockTarget = unlocks >= 150
    ? Math.max(0, unlocks - 10)
    : unlocks;

  suggestions.push({
    icon: "◉",
    title: "Create more phone-free time",
    current: `${socialHours.toFixed(1)} h of social media and ${unlocks} phone unlocks each day`,
    target: socialHours >= 4.5 || unlocks >= 150
      ? `First target: ${screenTarget.toFixed(1)} h and ${unlockTarget} unlocks per day`
      : "Keep your current routine and protect one phone-free period",
    detail: socialHours >= 4.5 || unlocks >= 150
      ? "Try removing 30 minutes of scrolling and grouping notifications so you check your phone less often."
      : "Keep notifications intentional and set aside one short period for meals, study or rest without your phone.",
  });

  const activityTarget = activityHours < 1
    ? activityHours + 0.25
    : activityHours;
  suggestions.push({
    icon: "↗",
    title: "Make room for movement",
    current: `${activityHours.toFixed(1)} h of physical activity each day`,
    target: activityHours < 1
      ? `A gentle first target: ${activityTarget.toFixed(2)} h per day`
      : "Keep building on the movement you already do",
    detail: activityHours < 1
      ? "Try adding 15 minutes of walking, stretching or another comfortable activity to your day."
      : "Keep a regular movement routine that fits your day and feels comfortable for you.",
  });

  const sleepTarget = sleepHours < 7 ? sleepHours + 0.25 : sleepHours;
  suggestions.push({
    icon: "☾",
    title: "Protect your rest",
    current: `${sleepHours.toFixed(1)} h of sleep each night`,
    target: sleepHours < 7
      ? `Try making room for ${sleepTarget.toFixed(2)} h first`
      : "Keep your sleep and wake times consistent",
    detail: sleepHours < 7
      ? "Consider shifting your wind-down time 15 minutes earlier and keeping a steady sleep schedule."
      : "A consistent bedtime routine can help you protect the rest you are already getting.",
  });

  if (studyHours < 1.5 || ["High", "Very High"].includes(payload.stress_level)) {
    const detailParts = [];
    if (studyHours < 1.5) {
      detailParts.push("Try one focused 25-minute study block, followed by a short break.");
    }
    if (["High", "Very High"].includes(payload.stress_level)) {
      detailParts.push("When pressure builds, pause briefly, breathe slowly or talk with someone you trust.");
    }
    suggestions.push({
      icon: "✧",
      title: "Support focus and take breaks",
      current: `${studyHours.toFixed(1)} h of study time · ${payload.stress_level.toLowerCase()} stress selected`,
      target: "One manageable step at a time",
      detail: detailParts.join(" "),
    });
  }

  byId("suggestionGrid").innerHTML = suggestions.map((item) => `
    <article class="suggestion-card">
      <div class="suggestion-card-top">
        <span class="suggestion-icon" aria-hidden="true">${escapeHtml(item.icon)}</span>
        <h3>${escapeHtml(item.title)}</h3>
      </div>
      <p class="suggestion-current">${escapeHtml(item.current)}</p>
      <div class="suggestion-target">${escapeHtml(item.target)}</div>
      <p class="suggestion-detail">${escapeHtml(item.detail)}</p>
    </article>`).join("");
}



function renderScoreInterpretation(score) {
    const title = byId("scoreBandTitle");
    const message = byId("scoreBandMessage");
    const formattedScore = score.toFixed(2);

    if (score < 5.6) {
        title.textContent = "Lower score range (below 5.6)";
        message.textContent =
            `Your predicted score of ${formattedScore}/10 falls in the lower third of scores in this dataset.`;

    } else if (score < 6.9) {
        title.textContent = "Middle score range (5.6 to below 6.9)";
        message.textContent =
            `Your predicted score of ${formattedScore}/10 falls in the middle third of scores in this dataset.`;

    } else {
        title.textContent = "Upper score range (6.9 and above)";
        message.textContent =
            `Your predicted score of ${formattedScore}/10 falls in the upper third of scores in this dataset.`;
    }
}

// ---------------------------------------------------------------------------
// Result actions
// ---------------------------------------------------------------------------


byId("editAnswersButton").addEventListener("click", () => {
  showScreen("assessment");
  setQuestion(0);
});

byId("printButton").addEventListener("click", () => window.print());

byId("retakeButton").addEventListener("click", () => {
  assessmentForm.reset();
  document.querySelectorAll('input[type="range"][data-output]').forEach((slider) => {
    const output = document.querySelector(slider.dataset.output);
    const decimals = Number(slider.dataset.decimals || 0);
    output.textContent = Number(slider.value).toFixed(decimals);
  });
  lastPayload = null;
  showScreen("assessment");
  setQuestion(0);
});


// Initialise the first question when the page is ready.
setQuestion(0);

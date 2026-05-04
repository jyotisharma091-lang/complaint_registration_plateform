const GEMINI_API_KEY = "AIzaSyAkdR4gpxvwlJef9NBGMD0eAxl6ymkVo0c"; // Replace with actual key

// === Init ===
console.log("Complaint Portal Script: Loaded");

// === LocalStorage helpers ===
function getComplaints() {
  try {
    return JSON.parse(localStorage.getItem("complaints") || "[]");
  } catch (e) {
    console.error("LocalStorage Parse Error:", e);
    return [];
  }
}

function saveComplaints(list) {
  try {
    localStorage.setItem("complaints", JSON.stringify(list));
  } catch (e) {
    console.error("LocalStorage Save Error:", e);
    alert("Could not save complaint. Your storage might be full.");
  }
}

// === Gemini API Call ===
async function generateAIQuestion(complaintText) {
  console.log("AI: Generating question for:", complaintText);

  // Using Gemini 2.5 Flash (2026 stable) via v1beta
  let url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`;

  const prompt = `You are a professional assistant for a city complaint portal. 
  The user has submitted this complaint: "${complaintText}".
  
  Task: Provide a structured 3-step response to gather essential details:
  1. Acknowledge: Briefly acknowledge the issue with empathy.
  2. Step-by-Step Request: Ask the user to provide a step-by-step description of the incident or chronological details.
  3. Final Question: Ask one clear, direct follow-up question that would help the department resolve this faster.
  
  Constraints: Return a structured response. Keep it professional and under 100 words total.`;

  const requestBody = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0.7, maxOutputTokens: 300 }
  };

  try {
    let response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(requestBody)
    });

    // Fallback if primary model is not available for some reason
    if (!response.ok) {
      console.warn("Primary AI model failed, trying fallback models...");
      // Try current stable fallbacks and latest aliases
      const fallbackModels = ["gemini-2.0-flash", "gemini-flash-latest", "gemini-1.5-flash-latest"];

      for (const model of fallbackModels) {
        console.log(`Trying fallback: ${model}`);
        url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`;
        response = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(requestBody)
        });
        if (response.ok) break;
      }
    }

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      console.error("Gemini API Error details:", errorData);
      const msg = errorData.error?.message || "Unknown API Error";
      throw new Error(`API Error (${response.status}): ${msg}`);
    }

    const data = await response.json();
    console.log("AI: Response received", data);

    if (data.candidates && data.candidates[0].content && data.candidates[0].content.parts[0].text) {
      return data.candidates[0].content.parts[0].text.trim();
    }

    throw new Error("Invalid response format from Gemini.");
  } catch (error) {
    console.error("AI: Fetch Error:", error);
    throw error;
  }
}

// === Home page: render complaint list ===
function renderComplaints() {
  const listEl = document.getElementById("complaint-list");
  if (!listEl) return;

  const complaints = getComplaints();
  const emptyEl = document.getElementById("empty-state");

  if (complaints.length === 0) {
    listEl.style.display = "none";
    if (emptyEl) emptyEl.style.display = "block";
    return;
  }

  if (emptyEl) emptyEl.style.display = "none";
  listEl.style.display = "flex";
  listEl.innerHTML = complaints
    .map(c => `
      <div class="complaint-card">
        <div class="card-header">
          <span class="card-name">${c.name}</span>
          <span class="card-date">${c.date}</span>
        </div>
        <div class="card-meta">
          <span>📍 ${c.city}</span>
          <span>📞 ${c.mobile}</span>
        </div>
        <div class="card-body">${c.complaint}</div>
        ${c.aiQuestion ? `
        <div class="complaint-ai-box">
          <span class="ai-q">AI Follow-up: ${c.aiQuestion}</span>
          <span class="ai-a"><strong>Answer:</strong> ${c.aiAnswer || "N/A"}</span>
        </div>` : ""}
      </div>`)
    .join("");
}

// === Add page: handle form submit ===
function initForm() {
  const form = document.getElementById("complaint-form");
  const submitBtn = document.getElementById("submit-btn");
  const aiContainer = document.getElementById("ai-question-container");
  const aiQuestionText = document.getElementById("ai-question-text");
  const complaintInput = document.getElementById("complaint");
  const aiAnswerInput = document.getElementById("ai-answer");

  if (!form || !submitBtn) {
    console.log("Form elements not found (probably on Home page)");
    return;
  }

  console.log("Form initialized successfully");

  let currentAIQuestion = "";
  let isQuestionGenerated = false;
  let lastProcessedComplaint = "";

  // Reset function
  function resetAIState() {
    isQuestionGenerated = false;
    aiContainer.classList.add("hidden");
    submitBtn.innerText = "Get Follow-up Question";
    submitBtn.type = "button";
    aiAnswerInput.required = false;
  }

  complaintInput.addEventListener("input", () => {
    if (isQuestionGenerated && complaintInput.value.trim() !== lastProcessedComplaint) {
      resetAIState();
    }
  });

  async function handleAIStage() {
    const complaintText = complaintInput.value.trim();
    if (!complaintText || complaintText.length < 10) {
      alert("Please provide a detailed complaint (at least 10 characters) before generating a follow-up.");
      complaintInput.focus();
      return;
    }

    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span class="loading-spinner"></span> AI is analyzing...';
    submitBtn.classList.add("loading");

    try {
      currentAIQuestion = await generateAIQuestion(complaintText);
      lastProcessedComplaint = complaintText;

      aiQuestionText.innerText = currentAIQuestion;
      aiContainer.classList.remove("hidden");
      aiAnswerInput.required = true;

      isQuestionGenerated = true;
      submitBtn.innerText = "Submit Final Complaint";
      submitBtn.type = "submit"; // Switch to submit for final stage

      setTimeout(() => {
        aiContainer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        aiAnswerInput.focus();
      }, 100);
    } catch (err) {
      alert("AI Error: " + err.message + "\n\nTry checking your API key or internet connection.");
    } finally {
      submitBtn.disabled = false;
      submitBtn.classList.remove("loading");
    }
  }

  // Handle button clicks
  submitBtn.addEventListener("click", (e) => {
    console.log("Button clicked, stage:", isQuestionGenerated ? "Final" : "AI");
    if (!isQuestionGenerated) {
      e.preventDefault();
      handleAIStage();
    }
    // If isQuestionGenerated is true, the button is type="submit", 
    // so it will trigger the form 'submit' event.
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    console.log("Form submission triggered");

    if (!isQuestionGenerated) {
      handleAIStage();
      return;
    }

    // Final data collection
    const entry = {
      name: document.getElementById("name").value.trim(),
      city: document.getElementById("city").value.trim(),
      mobile: document.getElementById("mobile").value.trim(),
      complaint: complaintInput.value.trim(),
      aiQuestion: currentAIQuestion,
      aiAnswer: aiAnswerInput.value.trim(),
      date: new Date().toLocaleDateString("en-IN", {
        day: "numeric", month: "short", year: "numeric"
      })
    };

    const complaints = getComplaints();
    complaints.unshift(entry);
    saveComplaints(complaints);

    submitBtn.disabled = true;
    submitBtn.innerText = "Successfully Registered!";

    setTimeout(() => {
      window.location.href = "index.html";
    }, 800);
  });
}

// === Start ===
document.addEventListener("DOMContentLoaded", () => {
  renderComplaints();
  initForm();
});


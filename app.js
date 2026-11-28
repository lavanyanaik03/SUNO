(() => {
  const $ = id => document.getElementById(id);

  const video = $("cameraVideo");
  const canvas = $("captureCanvas");
  const placeholder = $("cameraPlaceholder");

  const startCameraButton = $("startCameraButton");
  const captureButton = $("captureButton");
  const askButton = $("askButton");

  const micButton = $("micButton");
  const questionInput = $("questionInput");
  const languageSelect = $("languageSelect");

  const responseText = $("responseText");
  const responseMeta = $("responseMeta");
  const speakAgainButton = $("speakAgainButton");

  const statusText = $("statusText");
  const toast = $("toast");

  let cameraStream = null;
  let capturedImage = null;
  let lastAnswer = "";
  let recognition = null;

  const languages = {
    "en-IN": "English",
    "hi-IN": "Hindi",
    "kn-IN": "Kannada",
    "te-IN": "Telugu",
    "ta-IN": "Tamil"
  };

  // TOAST MESSAGE

  let toastTimer;

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("show");

    clearTimeout(toastTimer);

    toastTimer = setTimeout(() => {
      toast.classList.remove("show");
    }, 3500);
  }

  function setStatus(message) {
    statusText.textContent = message;
  }

  // START CAMERA

  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      showToast("Camera requires HTTPS or localhost.");
      return;
    }

    try {
      cameraStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        }
      });

      video.srcObject = cameraStream;

      await video.play();

      video.classList.add("active");
      placeholder.hidden = true;

      startCameraButton.disabled = true;
      startCameraButton.textContent = "Camera started";

      captureButton.disabled = false;

      setStatus("Camera ready");
      showToast("Camera started successfully.");

    } catch (error) {
      console.error(error);

      showToast(
        "Camera permission denied or camera unavailable."
      );
    }
  }

  // CAPTURE IMAGE

  function captureImage() {
    if (!cameraStream || !video.videoWidth) {
      showToast("Start the camera first.");
      return;
    }

    const maxWidth = 1280;

    const scale = Math.min(
      1,
      maxWidth / video.videoWidth
    );

    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);

    const context = canvas.getContext("2d");

    context.drawImage(
      video,
      0,
      0,
      canvas.width,
      canvas.height
    );

    capturedImage = canvas.toDataURL("image/jpeg", 0.82);

    askButton.disabled = false;

    responseText.textContent =
      "Your image is ready! Ask SUNO a question.";

    responseMeta.textContent =
      "The image will be sent when you press Ask SUNO.";

    setStatus("Image captured");

    showToast("Image captured successfully.");
  }

  // TEXT TO SPEECH

  function speak(text) {
    if (!("speechSynthesis" in window)) {
      showToast("Speech playback is unavailable.");
      return;
    }

    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(text);

    utterance.lang = languageSelect.value;
    utterance.rate = 0.9;
    utterance.pitch = 1;

    const voices = window.speechSynthesis.getVoices();

    const prefix = languageSelect.value.slice(0, 2);

    const selectedVoice =
      voices.find(v => v.lang.toLowerCase() ===
        languageSelect.value.toLowerCase()) ||
      voices.find(v => v.lang.toLowerCase().startsWith(prefix));

    if (selectedVoice) {
      utterance.voice = selectedVoice;
    }

    utterance.onerror = () => {
      showToast("Speech playback failed. Read the answer on screen.");
    };

    window.speechSynthesis.speak(utterance);
  }

  // ASK GEMINI

  async function askSuno() {
    const question =
      questionInput.value.trim() ||
      "Describe the important things visible in this image.";

    const apiBase = window.SUNO_CONFIG?.API_BASE_URL || "";

    if (!capturedImage) {
      showToast("Please capture an image first.");
      return;
    }

    if (
      !apiBase ||
      apiBase.includes("YOUR-WORKER-NAME")
    ) {
      showToast("Please configure the backend URL in config.js.");
      return;
    }

    askButton.disabled = true;
    captureButton.disabled = true;
    startCameraButton.disabled = true;

    askButton.textContent = "SUNO is thinking...";

    responseText.textContent =
      "Please wait while SUNO understands your surroundings.";

    responseMeta.textContent =
      "AI descriptions may be incorrect. Verify important information.";

    setStatus("Analysing image");

    try {
      const base64 = capturedImage.split(",")[1];

      const response = await fetch(
        `${apiBase.replace(/\/$/, "")}/describe`,
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json"
          },

          body: JSON.stringify({
            imageBase64: base64,
            mimeType: "image/jpeg",
            question,
            language: languageSelect.value
          })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Gemini request failed.");
      }

      lastAnswer = data.answer ||
        "Sorry, I could not understand this image.";

      responseText.textContent = lastAnswer;

      responseMeta.textContent =
        "Response language: " +
        languages[languageSelect.value];

      speak(lastAnswer);

      speakAgainButton.disabled = false;

      setStatus("Answer ready");

    } catch (error) {
      console.error(error);

      responseText.textContent =
        "SUNO could not process your request. " +
        error.message;

      responseMeta.textContent =
        "Check your internet connection and backend settings.";

      showToast(error.message);

      setStatus("Connection issue");

    } finally {
      askButton.disabled = !capturedImage;
      captureButton.disabled = !cameraStream;
      startCameraButton.disabled = !!cameraStream;

      askButton.textContent = "✦ Ask SUNO";
    }
  }

  // VOICE RECOGNITION

  function setupVoiceRecognition() {
    const SpeechRecognition =
      window.SpeechRecognition ||
      window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      micButton.disabled = true;
      micButton.title =
        "Voice recognition unavailable. Please type your question.";
      return;
    }

    recognition = new SpeechRecognition();

    recognition.lang = languageSelect.value;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      micButton.classList.add("listening");
      micButton.setAttribute("aria-label", "Stop listening");
      setStatus("Listening");
    };

    recognition.onresult = event => {
      questionInput.value =
        event.results[0][0].transcript;

      showToast("Your voice question was received.");
    };

    recognition.onerror = event => {
      showToast(
        event.error === "not-allowed"
          ? "Microphone permission denied."
          : "Voice recognition failed. Please try again."
      );
    };

    recognition.onend = () => {
      micButton.classList.remove("listening");
      micButton.setAttribute("aria-label", "Start voice input");
      setStatus("Ready");
    };
  }

  micButton.addEventListener("click", () => {
    if (!recognition) return;

    try {
      if (micButton.classList.contains("listening")) {
        recognition.stop();
      } else {
        recognition.lang = languageSelect.value;
        recognition.start();
      }
    } catch (error) {
      showToast("Microphone is busy. Please try again.");
    }
  });

  // LANGUAGE

  languageSelect.addEventListener("change", () => {
    if (recognition) {
      recognition.lang = languageSelect.value;
    }

    window.speechSynthesis?.cancel();

    showToast(
      "Language changed to " + languages[languageSelect.value]
    );
  });

  // QUICK QUESTIONS

  document.querySelectorAll("[data-prompt]").forEach(button => {
    button.addEventListener("click", () => {
      questionInput.value = button.dataset.prompt;
      questionInput.focus();
    });
  });

  // BUTTON EVENTS

  startCameraButton.addEventListener("click", startCamera);
  captureButton.addEventListener("click", captureImage);
  askButton.addEventListener("click", askSuno);

  speakAgainButton.addEventListener("click", () => {
    if (lastAnswer) speak(lastAnswer);
  });

  // HELP DIALOG

  $("helpButton").addEventListener("click", () => {
    $("helpDialog").showModal();
  });

  $("closeHelpButton").addEventListener("click", () => {
    $("helpDialog").close();
  });

  $("understandButton").addEventListener("click", () => {
    $("helpDialog").close();
  });

  // CLEANUP

  window.addEventListener("pagehide", () => {
    cameraStream?.getTracks().forEach(track => track.stop());
    window.speechSynthesis?.cancel();
  });

  // INITIALIZE

  setupVoiceRecognition();

})();

(() => {

"use strict";

const $ = id => document.getElementById(id);


// ELEMENTS

const video = $("cameraVideo");
const canvas = $("captureCanvas");

const cameraPlaceholder = $("cameraPlaceholder");

const startCamera = $("startCamera");
const stopCamera = $("stopCamera");
const captureImage = $("captureImage");
const liveVision = $("liveVision");

const imageUpload = $("imageUpload");
const imagePreview = $("imagePreview");
const removeImage = $("removeImage");

const questionInput = $("questionInput");
const sendButton = $("sendButton");

const micButton = $("micButton");
const wakeButton = $("wakeButton");
const stopButton = $("stopButton");

const responseText = $("responseText");
const responseInfo = $("responseInfo");

const assistantState = $("assistantState");
const assistantSubtitle = $("assistantSubtitle");

const languageSelect = $("languageSelect");

const listenAgain = $("listenAgain");
const copyResponse = $("copyResponse");

const historyList = $("historyList");

const volumeControl = $("volumeControl");
const speedControl = $("speedControl");

const connectionStatus = $("connectionStatus");
const cameraStatus = $("cameraStatus");

const toast = $("toast");


let cameraStream = null;
let selectedImage = null;
let lastAnswer = "";

let recognition = null;
let wakeRecognition = null;

let wakeEnabled = false;
let isListening = false;

let liveTimer = null;
let busy = false;

let currentFontSize = 100;

let conversationHistory = [];


// CONFIGURATION

const API_URL =
    window.SUNO_CONFIG?.API_BASE_URL || "";

const LANGUAGES = {

    "en-IN": "English",
    "hi-IN": "Hindi",
    "kn-IN": "Kannada",
    "te-IN": "Telugu",
    "ta-IN": "Tamil"

};


// TOAST

function showToast(message) {

    toast.textContent = message;

    toast.classList.add("show");

    clearTimeout(showToast.timer);

    showToast.timer = setTimeout(() => {

        toast.classList.remove("show");

    }, 3500);

}


// STATUS

function setStatus(status, subtitle) {

    assistantState.textContent = status;

    if (subtitle) {
        assistantSubtitle.textContent = subtitle;
    }

}


// API CONNECTION

function getApiUrl() {

    if (
        !API_URL ||
        API_URL.includes("YOUR-WORKER")
    ) {

        throw new Error(
            "Please configure your Cloudflare Worker URL in config.js."
        );

    }

    return API_URL.replace(/\/$/, "");

}


// CAMERA

async function openCamera() {

    try {

        if (!navigator.mediaDevices?.getUserMedia) {

            throw new Error(
                "Camera requires HTTPS or localhost."
            );

        }

        cameraStream =
            await navigator.mediaDevices.getUserMedia({

                video: {
                    facingMode: { ideal: "environment" },
                    width: { ideal: 1280 },
                    height: { ideal: 720 }
                },

                audio: false

            });


        video.srcObject = cameraStream;

        await video.play();

        video.classList.add("active");

        cameraPlaceholder.hidden = true;

        startCamera.disabled = true;
        captureImage.disabled = false;
        liveVision.disabled = false;
        stopCamera.disabled = false;

        cameraStatus.textContent = "Camera active";

        showToast("Camera started successfully.");

    } catch (error) {

        console.error(error);

        showToast(error.message);

    }

}


// STOP CAMERA

function closeCamera() {

    stopLiveVision();

    if (cameraStream) {

        cameraStream.getTracks().forEach(track => {
            track.stop();
        });

    }

    cameraStream = null;

    video.srcObject = null;

    video.classList.remove("active");

    cameraPlaceholder.hidden = false;

    startCamera.disabled = false;
    captureImage.disabled = true;
    liveVision.disabled = true;
    stopCamera.disabled = true;

    cameraStatus.textContent = "Camera off";

}


// CAPTURE IMAGE

function captureCurrentFrame() {

    if (!cameraStream || !video.videoWidth) {

        throw new Error("Start the camera first.");

    }

    const maxWidth = 1280;

    const scale = Math.min(
        1,
        maxWidth / video.videoWidth
    );

    canvas.width =
        Math.round(video.videoWidth * scale);

    canvas.height =
        Math.round(video.videoHeight * scale);


    const ctx = canvas.getContext("2d");

    ctx.drawImage(
        video,
        0,
        0,
        canvas.width,
        canvas.height
    );

    const dataURL =
        canvas.toDataURL("image/jpeg", 0.82);

    selectedImage = {

        base64: dataURL.split(",")[1],

        mimeType: "image/jpeg",

        preview: dataURL

    };

    imagePreview.src = dataURL;

    imagePreview.hidden = false;

    removeImage.hidden = false;

    showToast("Image captured.");

}


// IMAGE UPLOAD

imageUpload.addEventListener("change", event => {

    const file = event.target.files[0];

    if (!file) return;

    const allowedTypes = [
        "image/jpeg",
        "image/png",
        "image/webp"
    ];

    if (!allowedTypes.includes(file.type)) {

        showToast("Please upload JPG, PNG or WEBP.");

        return;

    }

    if (file.size > 5 * 1024 * 1024) {

        showToast("Image must be smaller than 5 MB.");

        imageUpload.value = "";

        return;

    }

    const reader = new FileReader();

    reader.onload = () => {

        const result = reader.result;

        selectedImage = {

            base64: result.split(",")[1],

            mimeType: file.type,

            preview: result

        };

        imagePreview.src = result;

        imagePreview.hidden = false;

        removeImage.hidden = false;

        showToast("Image uploaded successfully.");

    };

    reader.onerror = () => {
        showToast("Could not read the image.");
    };

    reader.readAsDataURL(file);

});


// REMOVE IMAGE

removeImage.addEventListener("click", () => {

    selectedImage = null;

    imagePreview.src = "";

    imagePreview.hidden = true;

    removeImage.hidden = true;

    imageUpload.value = "";

    showToast("Image removed.");

});


// GEMINI REQUEST

async function askGemini(task = "describe", customQuestion = "") {

    if (busy) return;

    if (!selectedImage) {

        showToast(
            "Please capture or upload an image first."
        );

        return;

    }

    const question =
        customQuestion ||
        questionInput.value.trim() ||
        "Describe the visible surroundings.";

    busy = true;

    sendButton.disabled = true;

    setStatus(
        "SUNO is thinking...",
        "Analysing your visual information."
    );

    document.body.classList.add("thinking");

    responseText.textContent =
        "Please wait while SUNO understands the image.";

    responseInfo.textContent =
        "AI analysis in progress...";


    try {

        const response = await fetch(
            `${getApiUrl()}/api/describe`,

            {

                method: "POST",

                headers: {
                    "Content-Type": "application/json"
                },

                body: JSON.stringify({

                    imageBase64: selectedImage.base64,

                    mimeType: selectedImage.mimeType,

                    question: question,

                    task: task,

                    language: languageSelect.value

                })

            }

        );


        const data = await response.json();

        if (!response.ok) {

            throw new Error(
                data.error || "AI service failed."
            );

        }

        lastAnswer = data.answer;

        responseText.textContent = lastAnswer;

        responseInfo.textContent =
            "Response language: " +
            LANGUAGES[languageSelect.value];

        listenAgain.disabled = false;

        copyResponse.disabled = false;

        saveHistory(question, lastAnswer);

        speak(lastAnswer);

        setStatus(
            "SUNO has responded.",
            "You can ask another question."
        );

    } catch (error) {

        console.error(error);

        responseText.textContent = error.message;

        responseInfo.textContent =
            "Please check your connection and try again.";

        setStatus("Something went wrong.");

        showToast(error.message);

    } finally {

        busy = false;

        sendButton.disabled = false;

        document.body.classList.remove("thinking");

    }

}


// TEXT QUESTION

async function askTextQuestion() {

    const question = questionInput.value.trim();

    if (!question) {

        showToast("Please enter your question.");

        return;

    }

    if (!selectedImage) {

        showToast(
            "Please capture or upload an image first."
        );

        return;

    }

    await askGemini("describe", question);

    questionInput.value = "";

}


// BUTTON EVENTS

startCamera.addEventListener("click", openCamera);

stopCamera.addEventListener("click", closeCamera);

captureImage.addEventListener("click", () => {

    try {

        captureCurrentFrame();

    } catch (error) {

        showToast(error.message);

    }

});

sendButton.addEventListener("click", askTextQuestion);

questionInput.addEventListener("keydown", event => {

    if (event.key === "Enter") {
        askTextQuestion();
    }

});


// IMAGE TASK BUTTONS

document.querySelectorAll("[data-task]").forEach(button => {

    button.addEventListener("click", () => {

        const task = button.dataset.task;

        const prompts = {

            describe:
                "Describe the visible surroundings clearly.",

            objects:
                "Identify the visible everyday objects and describe their positions when supported by the image.",

            read:
                "Extract and read all clearly visible text in the image. Preserve the wording and explain when text is unclear."

        };

        askGemini(task, prompts[task]);

    });

});


// LIVE VISION

async function analyseLiveFrame() {

    if (!cameraStream || busy) return;

    try {

        captureCurrentFrame();

        await askGemini(
            "describe",
            "Describe the current camera view. Mention clearly visible objects and any notable visible changes. Do not invent details."
        );

    } catch (error) {

        console.error(error);

    }

}


function startLiveVision() {

    if (!cameraStream) {

        showToast("Start the camera first.");

        return;

    }

    if (liveTimer) return;

    liveVision.textContent = "Stop Live Analysis";

    cameraStatus.textContent = "Live analysis";

    showToast(
        "Live analysis started. Frames are sent approximately every 12 seconds."
    );

    analyseLiveFrame();

    liveTimer = setInterval(
        analyseLiveFrame,
        12000
    );

}


function stopLiveVision() {

    if (liveTimer) {

        clearInterval(liveTimer);

        liveTimer = null;

    }

    liveVision.textContent = "Start Live Analysis";

    if (cameraStream) {
        cameraStatus.textContent = "Camera active";
    }

}


liveVision.addEventListener("click", () => {

    if (liveTimer) {

        stopLiveVision();

        showToast("Live analysis stopped.");

    } else {

        startLiveVision();

    }

});


// SPEECH OUTPUT

function speak(text, onEnd = null) {

    if (!("speechSynthesis" in window)) {

        showToast("Speech synthesis is unavailable.");

        return;

    }

    window.speechSynthesis.cancel();

    const utterance =
        new SpeechSynthesisUtterance(text);

    utterance.lang = languageSelect.value;

    utterance.volume =
        Number(volumeControl.value) / 100;

    utterance.rate =
        Number(speedControl.value);

    const voices =
        window.speechSynthesis.getVoices();

    const prefix =
        languageSelect.value.slice(0, 2);

    const selectedVoice =
        voices.find(v =>
            v.lang.toLowerCase() ===
            languageSelect.value.toLowerCase()
        ) ||
        voices.find(v =>
            v.lang.toLowerCase().startsWith(prefix)
        );

    if (selectedVoice) {
        utterance.voice = selectedVoice;
    }

    utterance.onstart = () => {

        document.body.classList.add("speaking");

        setStatus("SUNO is speaking.");

    };

    utterance.onend = () => {

        document.body.classList.remove("speaking");

        if (onEnd) onEnd();

        if (wakeEnabled) {
            startWakeListening();
        }

    };

    utterance.onerror = () => {

        document.body.classList.remove("speaking");

    };

    window.speechSynthesis.speak(utterance);

}


// REPEAT

listenAgain.addEventListener("click", () => {

    if (lastAnswer) speak(lastAnswer);

});


// STOP SPEECH

stopButton.addEventListener("click", () => {

    window.speechSynthesis.cancel();

    if (recognition) {
        recognition.stop();
    }

    if (wakeRecognition) {
        wakeRecognition.stop();
    }

    document.body.classList.remove("speaking");

    document.body.classList.remove("listening");

    showToast("SUNO stopped.");

});


// COPY RESPONSE

copyResponse.addEventListener("click", async () => {

    if (!lastAnswer) return;

    try {

        await navigator.clipboard.writeText(lastAnswer);

        showToast("Response copied.");

    } catch {

        showToast("Could not copy the response.");

    }

});


// VOLUME

volumeControl.addEventListener("input", () => {

    $("volumeValue").textContent =
        volumeControl.value + "%";

});


// SPEECH RECOGNITION

const SpeechRecognition =
    window.SpeechRecognition ||
    window.webkitSpeechRecognition;


function createRecognition(continuous = false) {

    if (!SpeechRecognition) {

        showToast(
            "Voice recognition is not supported in this browser."
        );

        return null;

    }

    const rec = new SpeechRecognition();

    rec.lang = languageSelect.value;

    rec.continuous = continuous;

    rec.interimResults = true;

    rec.maxAlternatives = 1;

    return rec;

}


function startVoiceInput() {

    if (!SpeechRecognition) {

        showToast(
            "Please use Chrome for browser voice recognition."
        );

        return;

    }

    if (recognition) {
        recognition.stop();
    }

    recognition = createRecognition(false);

    let finalTranscript = "";

    recognition.onstart = () => {

        isListening = true;

        document.body.classList.add("listening");

        setStatus(
            "I'm listening...",
            "Speak your question."
        );

    };


    recognition.onresult = event => {

        finalTranscript = "";

        for (
            let i = event.resultIndex;
            i < event.results.length;
            i++
        ) {

            finalTranscript +=
                event.results[i][0].transcript;

        }

        questionInput.value = finalTranscript;

    };


    recognition.onerror = event => {

        if (event.error !== "no-speech") {
            showToast("Voice recognition: " + event.error);
        }

    };


    recognition.onend = async () => {

        isListening = false;

        document.body.classList.remove("listening");

        if (finalTranscript.trim()) {

            questionInput.value =
                finalTranscript.trim();

            await askTextQuestion();

        } else {

            setStatus("Ready", "You can speak again.");

        }

    };


    try {

        recognition.start();

    } catch (error) {

        showToast("Microphone is busy.");

    }

}


micButton.addEventListener("click", () => {

    if (isListening && recognition) {

        recognition.stop();

    } else {

        startVoiceInput();

    }

});


// EXPERIMENTAL HEY SUNO

function startWakeListening() {

    if (!wakeEnabled || !SpeechRecognition) return;

    if (wakeRecognition) {
        wakeRecognition.stop();
    }

    wakeRecognition = createRecognition(true);

    if (!wakeRecognition) return;

    wakeRecognition.interimResults = false;

    wakeRecognition.onresult = event => {

        const transcript =
            event.results[event.results.length - 1][0]
                .transcript
                .toLowerCase()
                .trim();

        if (
            transcript.includes("hey suno") ||
            transcript.includes("hello suno")
        ) {

            wakeRecognition.stop();

            document.body.classList.add("listening");

            speak(
                "Hello! I'm here. How can I help you?",
                () => {
                    startVoiceInput();
                }
            );

        }

    };

    wakeRecognition.onend = () => {

        if (
            wakeEnabled &&
            !window.speechSynthesis.speaking &&
            !isListening
        ) {

            setTimeout(startWakeListening, 800);

        }

    };

    try {

        wakeRecognition.start();

    } catch (error) {

        console.error(error);

    }

}


wakeButton.addEventListener("click", () => {

    if (!SpeechRecognition) {

        showToast("Wake-word support is unavailable.");

        return;

    }

    wakeEnabled = !wakeEnabled;

    if (wakeEnabled) {

        wakeButton.classList.add("active");

        wakeButton.querySelector("span").textContent =
            "Wake ON";

        startWakeListening();

        showToast(
            "Wake phrase enabled. Say Hey SUNO."
        );

    } else {

        wakeButton.classList.remove("active");

        wakeButton.querySelector("span").textContent =
            "Hey SUNO";

        wakeRecognition?.stop();

        showToast("Wake phrase disabled.");

    }

});


// LANGUAGE

languageSelect.addEventListener("change", () => {

    if (recognition) recognition.stop();

    if (wakeRecognition) wakeRecognition.stop();

    window.speechSynthesis.cancel();

    showToast(
        "Language changed to " +
        LANGUAGES[languageSelect.value]
    );

});


// HISTORY

function loadHistory() {

    try {

        conversationHistory =
            JSON.parse(
                localStorage.getItem("sunoHistory") || "[]"
            );

    } catch {

        conversationHistory = [];

    }

    renderHistory();

}


function saveHistory(question, answer) {

    conversationHistory.unshift({

        id: Date.now(),

        question,

        answer,

        date: new Date().toLocaleString()

    });

    conversationHistory =
        conversationHistory.slice(0, 30);

    localStorage.setItem(
        "sunoHistory",
        JSON.stringify(conversationHistory)
    );

    renderHistory();

}


function renderHistory() {

    historyList.innerHTML = "";

    if (!conversationHistory.length) {

        historyList.innerHTML =
            '<p class="empty-history">No conversations yet.</p>';

        return;

    }

    conversationHistory.forEach(item => {

        const div = document.createElement("div");

        div.className = "history-item";

        const question = document.createElement("strong");
        question.textContent = item.question;

        const answer = document.createElement("p");
        answer.textContent = item.answer;

        const date = document.createElement("small");
        date.textContent = item.date;

        const replay = document.createElement("button");
        replay.textContent = "Listen again";

        replay.addEventListener("click", () => {
            speak(item.answer);
        });

        div.append(question, answer, date, replay);

        historyList.appendChild(div);

    });

}


$("clearHistory").addEventListener("click", () => {

    if (!confirm("Clear all conversation history?")) return;

    conversationHistory = [];

    localStorage.removeItem("sunoHistory");

    renderHistory();

    showToast("History cleared.");

});


// ACCESSIBILITY

$("increaseText").addEventListener("click", () => {

    currentFontSize = Math.min(140, currentFontSize + 10);

    document.documentElement.style.fontSize =
        currentFontSize + "%";

});


$("decreaseText").addEventListener("click", () => {

    currentFontSize = Math.max(80, currentFontSize - 10);

    document.documentElement.style.fontSize =
        currentFontSize + "%";

});


$("contrastButton").addEventListener("click", () => {

    document.body.classList.toggle("high-contrast");

});


$("motionButton").addEventListener("click", () => {

    document.body.classList.toggle("reduced-motion");

});


// NAVIGATION

function goToAssistant() {

    $("assistant").scrollIntoView({

        behavior: "smooth"

    });

}

$("heroStart").addEventListener("click", goToAssistant);

$("navStart").addEventListener("click", goToAssistant);

$("orbButton").addEventListener("click", startVoiceInput);


// API HEALTH CHECK

async function checkBackend() {

    try {

        const response = await fetch(
            `${getApiUrl()}/api/health`
        );

        if (!response.ok) {
            throw new Error("Backend unavailable");
        }

        const data = await response.json();

        connectionStatus.innerHTML =
            '<span class="status-dot"></span>' +
            (data.configured ? "AI Connected" : "API key missing");

    } catch {

        connectionStatus.innerHTML =
            '<span class="status-dot"></span> Backend not connected';

    }

}


// CLEANUP

window.addEventListener("pagehide", () => {

    closeCamera();

    window.speechSynthesis?.cancel();

    wakeEnabled = false;

});


// INITIALIZE

loadHistory();

checkBackend();

$("volumeValue").textContent = "100%";

})();

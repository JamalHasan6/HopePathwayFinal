/* ===================================================
   Hope Pathways — Vanilla JavaScript
   No frameworks · No libraries · No API calls
   =================================================== */

(function () {
  "use strict";

  /* --------------------------------------------------
     Detect which page we are on and bootstrap
     -------------------------------------------------- */
  var page = detectPage();
  if (page === "chat") initChat();
  if (page === "result") initResult();

  function detectPage() {
    if (document.getElementById("chat-messages")) return "chat";
    if (document.getElementById("result-content")) return "result";
    return "landing";
  }

  /* ==================================================
     CHAT PAGE LOGIC
     ================================================== */

  // 4-step conversation flow
  var steps = [
    {
      assistant:
        "Hi, I\u2019m glad you\u2019re here. You don\u2019t have to share anything you\u2019re not comfortable with. How are you feeling today?",
      options: [
        "Not great",
        "I\u2019m really struggling",
        "I\u2019m worried about someone",
        "I just want information",
      ],
    },
    {
      assistant:
        "Thank you for sharing. Is this about you, or someone else?",
      options: ["It\u2019s about me", "It\u2019s about someone else", "I\u2019m not sure"],
    },
    {
      assistant:
        "Are you or someone else in immediate danger right now?",
      options: ["Yes, immediate danger", "No, but I need support", "Not sure"],
    },
    {
      assistant:
        "Thank you. One more question \u2014 what kind of support would feel most useful right now?",
      options: [
        "Talk to someone",
        "Find local support",
        "Get practical information",
        "I need urgent help",
      ],
    },
  ];

  var currentStep = 0;
  var answers = [];

  function initChat() {
    // Clear any previous session
    currentStep = 0;
    answers = [];

    // Restart button
    document.getElementById("restart-btn").addEventListener("click", function () {
      localStorage.removeItem("hp_answers");
      localStorage.removeItem("hp_resultType");
      location.reload();
    });

    showStep(currentStep);
  }

  /* Show a step: render assistant bubble + option buttons */
  function showStep(idx) {
    var step = steps[idx];
    if (!step) return;

    updateProgress(idx);
    addBubble(step.assistant, "assistant");
    renderOptions(step.options);
  }

  /* Add a chat bubble to the message area */
  function addBubble(text, role) {
    var container = document.getElementById("chat-messages");
    var div = document.createElement("div");
    div.className = "bubble " + role;
    div.textContent = text;
    container.appendChild(div);
    // Auto-scroll
    container.scrollTop = container.scrollHeight;
  }

  /* Render option buttons */
  function renderOptions(options) {
    var container = document.getElementById("chat-options");
    container.innerHTML = "";

    options.forEach(function (label) {
      var btn = document.createElement("button");
      btn.className = "option-btn";
      btn.textContent = label;
      btn.addEventListener("click", function () {
        handleAnswer(label);
      });
      container.appendChild(btn);
    });
  }

  /* Handle user answer */
  function handleAnswer(label) {
    // Show user bubble
    addBubble(label, "user");

    // Store answer
    answers.push({ step: currentStep + 1, answer: label });

    // Clear options while transitioning
    document.getElementById("chat-options").innerHTML = "";

    currentStep++;

    if (currentStep < steps.length) {
      // Small delay for natural feel
      setTimeout(function () {
        showStep(currentStep);
      }, 400);
    } else {
      // Done — determine result and redirect
      finishChat();
    }
  }

  /* Determine resultType and go to result.html */
  function finishChat() {
    var resultType = determineResult(answers);

    localStorage.setItem("hp_answers", JSON.stringify(answers));
    localStorage.setItem("hp_resultType", resultType);

    // Brief pause so the user sees their final answer
    setTimeout(function () {
      // FUTURE: This is where we would send answers to an AI triage API,
      //         trigger SMS/WhatsApp confirmation, or alert staff via a
      //         real-time dashboard for human escalation.
      window.location.href = "result.html";
    }, 600);
  }

  /* Determine result pathway from answers */
  function determineResult(answers) {
    var crisis = false;
    var type = "hub"; // default

    answers.forEach(function (a) {
      var val = a.answer;

      // Crisis pathway
      if (val === "Yes, immediate danger" || val === "I need urgent help") {
        crisis = true;
      }

      // Peer pathway
      if (val === "Talk to someone") {
        type = "peer";
      }

      // Info pathway
      if (val === "Get practical information" || val === "I just want information") {
        type = "info";
      }

      // Hub pathway
      if (val === "Find local support") {
        type = "hub";
      }
    });

    return crisis ? "crisis" : type;
  }

  /* Update progress dots & text */
  function updateProgress(idx) {
    for (var i = 1; i <= 4; i++) {
      var dot = document.getElementById("dot-" + i);
      if (!dot) continue;
      dot.className = "dot";
      if (i < idx + 1) dot.classList.add("done");
      if (i === idx + 1) dot.classList.add("active");
    }
    var text = document.getElementById("step-text");
    if (text) text.textContent = "Step " + (idx + 1) + " of 4";
  }

  /* ==================================================
     RESULT PAGE LOGIC
     ================================================== */

  function initResult() {
    var resultType = localStorage.getItem("hp_resultType") || "hub";
    var container = document.getElementById("result-content");

    var html = "";

    switch (resultType) {
      case "crisis":
        html = renderCrisis();
        break;
      case "peer":
        html = renderPeer();
        break;
      case "info":
        html = renderInfo();
        break;
      case "hub":
      default:
        html = renderHub();
        break;
    }

    container.innerHTML = html;

    // Bind "Start again" buttons
    container.querySelectorAll(".js-restart").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.preventDefault();
        localStorage.removeItem("hp_answers");
        localStorage.removeItem("hp_resultType");
        window.location.href = "chat.html";
      });
    });
  }

  /* ---- Crisis result ---- */
  function renderCrisis() {
    return (
      '<section class="result-hero">' +
        '<div class="result-icon">🆘</div>' +
        '<h1>Urgent support is available now.</h1>' +
        '<p>If you or someone else is in immediate danger, call 000 now. You can also contact Lifeline or Suicide Call Back Service for immediate support.</p>' +
      '</section>' +
      '<div class="crisis-buttons">' +
        '<a href="tel:000" class="btn btn-warm btn-block">Call 000</a>' +
        '<a href="tel:131114" class="btn btn-warm btn-block">Lifeline 13 11 14</a>' +
        '<a href="tel:1300659467" class="btn btn-warm btn-block">Suicide Call Back Service 1300 659 467</a>' +
      '</div>' +
      // FUTURE: In a real deployment this would trigger a staff alert
      //         via WebSocket / push notification to the duty manager dashboard.
      '<p class="result-note">This prototype would alert staff in a real deployment.</p>' +
      '<div class="result-actions">' +
        '<a href="#" class="btn btn-secondary btn-small js-restart">Start again</a>' +
      '</div>'
    );
  }

  /* ---- Hub result ---- */
  function renderHub() {
    return (
      '<section class="result-hero">' +
        '<div class="result-icon">🏥</div>' +
        '<h1>A local support pathway may help.</h1>' +
        '<p>Based on your answers, a local mental health support hub or walk-in service could be a helpful next step.</p>' +
      '</section>' +
      '<div class="result-cards">' +
        resultCard("🏠", "Evolve Mental Health &amp; Wellbeing Hub", "Walk-in support and community programs") +
        resultCard("🩺", "Local GP or community health service", "Book an appointment for an assessment") +
        resultCard("📅", "Follow-up check-in", "Option for a guided follow-up in the future") +
        // FUTURE: Pull real service directory data from a local support API
        //         and show distance / opening hours.
      '</div>' +
      '<div class="result-actions">' +
        '<a href="#" class="btn btn-primary btn-small js-restart">Start again</a>' +
      '</div>'
    );
  }

  /* ---- Peer result ---- */
  function renderPeer() {
    return (
      '<section class="result-hero">' +
        '<div class="result-icon">🤝</div>' +
        '<h1>Connection support may help.</h1>' +
        '<p>Based on your answers, peer support or speaking with someone could be a helpful next step.</p>' +
      '</section>' +
      '<div class="result-cards">' +
        resultCard("👤", "Peer support worker", "Speak with someone who has lived experience") +
        resultCard("👥", "Community group", "Join a local or online peer support group") +
        resultCard("📞", "Phone support", "Talk to a trained volunteer or counsellor") +
        // FUTURE: Integrate with SMS / WhatsApp entry points so users
        //         can continue the conversation on their preferred channel.
      '</div>' +
      '<div class="result-actions">' +
        '<a href="#" class="btn btn-primary btn-small js-restart">Start again</a>' +
      '</div>'
    );
  }

  /* ---- Info result ---- */
  function renderInfo() {
    return (
      '<section class="result-hero">' +
        '<div class="result-icon">📘</div>' +
        '<h1>Information and self-guided support.</h1>' +
        '<p>Based on your answers, practical information and self-guided resources may be a good starting point.</p>' +
      '</section>' +
      '<div class="result-cards">' +
        resultCard("🧘", "Coping strategies", "Practical techniques for managing difficult moments") +
        resultCard("📍", "Local service information", "Find services and support near you") +
        resultCard("💬", "How to support someone else", "Guidance on helping a friend or family member") +
        // FUTURE: Link to curated resource library or AI-powered
        //         information retrieval for personalised content.
      '</div>' +
      '<div class="result-actions">' +
        '<a href="#" class="btn btn-primary btn-small js-restart">Start again</a>' +
      '</div>'
    );
  }

  /* Helper — render a single result card */
  function resultCard(icon, title, desc) {
    return (
      '<div class="result-card">' +
        '<div class="rc-icon">' + icon + '</div>' +
        '<div>' +
          '<h4>' + title + '</h4>' +
          '<p>' + desc + '</p>' +
        '</div>' +
      '</div>'
    );
  }
})();

import { useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import ChatBubble from "../components/ChatBubble";
import ProgressBar from "../components/ProgressBar";
import { ChatStep, CheckInAnswer, ResultType } from "../types";

const STEPS: ChatStep[] = [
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
    assistant: "Thank you for sharing. Is this about you, or someone else?",
    options: ["It\u2019s about me", "It\u2019s about someone else", "I\u2019m not sure"],
  },
  {
    assistant: "Are you or someone else in immediate danger right now?",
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

interface Message {
  text: string;
  role: "assistant" | "user";
}

function Chat() {
  const navigate = useNavigate();
  const [currentStep, setCurrentStep] = useState(0);
  const [messages, setMessages] = useState<Message[]>([
    { text: STEPS[0].assistant, role: "assistant" },
  ]);
  const [answers, setAnswers] = useState<CheckInAnswer[]>([]);
  const [showOptions, setShowOptions] = useState(true);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  function handleOption(answer: string) {
    const newAnswers = [...answers, { step: currentStep + 1, answer }];
    setAnswers(newAnswers);
    setMessages((prev) => [...prev, { text: answer, role: "user" }]);
    setShowOptions(false);

    const nextStep = currentStep + 1;

    if (nextStep < STEPS.length) {
      setTimeout(() => {
        setCurrentStep(nextStep);
        setMessages((prev) => [
          ...prev,
          { text: STEPS[nextStep].assistant, role: "assistant" },
        ]);
        setShowOptions(true);
      }, 400);
    } else {
      // Complete — determine result and navigate
      setTimeout(() => {
        const resultType = determineResult(newAnswers);
        localStorage.setItem("hp_answers", JSON.stringify(newAnswers));
        localStorage.setItem("hp_resultType", resultType);

        // FUTURE: POST to /api/session/:id/complete for server-side triage
        // FUTURE: Trigger SMS/WhatsApp confirmation
        // FUTURE: Alert staff dashboard on crisis pathway

        navigate("/result");
      }, 600);
    }
  }

  function handleRestart() {
    localStorage.removeItem("hp_answers");
    localStorage.removeItem("hp_resultType");
    setCurrentStep(0);
    setAnswers([]);
    setMessages([{ text: STEPS[0].assistant, role: "assistant" }]);
    setShowOptions(true);
  }

  return (
    <div className="chat-wrapper">
      {/* Header */}
      <div className="chat-header">
        <div className="logo">🌿 Hope Pathways</div>
        <div className="chat-subtitle">Support navigator</div>
      </div>

      {/* Progress */}
      <ProgressBar currentStep={currentStep} totalSteps={STEPS.length} />

      {/* Messages */}
      <div className="chat-messages">
        {messages.map((msg, i) => (
          <ChatBubble key={i} text={msg.text} role={msg.role} />
        ))}
        <div ref={messagesEndRef} />
      </div>

      {/* Options */}
      {showOptions && (
        <div className="chat-options">
          {STEPS[currentStep].options.map((option) => (
            <button
              key={option}
              className="option-btn"
              onClick={() => handleOption(option)}
            >
              {option}
            </button>
          ))}
        </div>
      )}

      {/* Disabled input */}
      <div className="chat-footer">
        <input type="text" disabled placeholder="Choose an option above\u2026" />
      </div>

      {/* Restart */}
      <button className="restart-link" onClick={handleRestart}>
        ↻ Restart demo
      </button>
    </div>
  );
}

function determineResult(answers: CheckInAnswer[]): ResultType {
  let crisis = false;
  let type: ResultType = "hub";

  for (const a of answers) {
    if (a.answer === "Yes, immediate danger" || a.answer === "I need urgent help") {
      crisis = true;
    }
    if (a.answer === "Talk to someone") type = "peer";
    if (a.answer === "Get practical information" || a.answer === "I just want information") type = "info";
    if (a.answer === "Find local support") type = "hub";
  }

  return crisis ? "crisis" : type;
}

export default Chat;

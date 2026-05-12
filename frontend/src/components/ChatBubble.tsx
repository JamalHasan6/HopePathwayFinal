interface ChatBubbleProps {
  text: string;
  role: "assistant" | "user";
}

function ChatBubble({ text, role }: ChatBubbleProps) {
  return <div className={`bubble ${role}`}>{text}</div>;
}

export default ChatBubble;

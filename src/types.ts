export interface Message {
  id: string;
  sender: string;
  text: string;
  timestamp: string; // e.g. "14:02:11"
  isMagenta: boolean; // styling accent toggle
}

export interface ChatState {
  code: string;
  users: string[];
  messages: Message[];
  avatars?: Record<string, string>; // Maps username to selected avatar key
}

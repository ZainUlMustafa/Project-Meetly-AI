import { AudioLines, Upload } from "lucide-react";

type Props = {
  onUpload: () => void;
};

export default function WelcomePanel({ onUpload }: Props) {
  return (
    <div className="welcome-panel">
      <div className="welcome-icon"><AudioLines size={27} /></div>
      <span className="eyebrow">YOUR MEETING WORKSPACE</span>
      <h1>Make every meeting<br />move work forward.</h1>
      <p>Upload a timestamped transcript to get useful insights and a conversation you can search.</p>
      <button className="primary-button" onClick={onUpload}>
        <Upload size={16} /> Upload your first meeting
      </button>
    </div>
  );
}

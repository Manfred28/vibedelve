import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { TUTORIAL_SHOT_IDS, TutorialShotStage } from "./ui/TutorialShotStage.tsx";
import "./index.css";

const shotParam = new URLSearchParams(window.location.search).get("tutorialShot");
const shot = TUTORIAL_SHOT_IDS.find((id) => id === shotParam);

createRoot(document.getElementById("root")!).render(shot ? <TutorialShotStage scene={shot} /> : <App />);

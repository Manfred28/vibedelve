import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { TUTORIAL_SHOT_IDS, TutorialShotStage } from "./ui/TutorialShotStage.tsx";
import { BossSheetStage, getSheetRequest } from "./ui/BossSheetStage.tsx";
import "./index.css";

const shotParam = new URLSearchParams(window.location.search).get("tutorialShot");
const shot = TUTORIAL_SHOT_IDS.find((id) => id === shotParam);

const sheet = getSheetRequest(window.location.search);

createRoot(document.getElementById("root")!).render(
  sheet ? <BossSheetStage {...sheet} /> : shot ? <TutorialShotStage scene={shot} /> : <App />
);

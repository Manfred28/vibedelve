import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { TutorialShotStage, type TutorialShotId } from "./ui/TutorialShotStage.tsx";
import "./index.css";

const VALID_SHOTS = new Set<TutorialShotId>([
  "dash-evade",
  "three-bodies",
  "boss-telegraphs",
  "weakpoint-stagger",
  "bio-anchor",
  "voltaic-ink",
]);

const shotParam = new URLSearchParams(window.location.search).get("tutorialShot") as TutorialShotId | null;

createRoot(document.getElementById("root")!).render(
  shotParam && VALID_SHOTS.has(shotParam) ? <TutorialShotStage scene={shotParam} /> : <App />
);

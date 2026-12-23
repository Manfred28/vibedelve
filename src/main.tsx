import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { TUTORIAL_SHOT_IDS, TutorialShotStage } from "./ui/TutorialShotStage.tsx";
import { BossSheetStage, getSheetRequest } from "./ui/BossSheetStage.tsx";
import { getOrganSheetView, OrganSheetStage } from "./ui/OrganSheetStage.tsx";
import "./index.css";

const shotParam = new URLSearchParams(window.location.search).get("tutorialShot");
const shot = TUTORIAL_SHOT_IDS.find((id) => id === shotParam);

const sheet = getSheetRequest(window.location.search);
const organSheet = getOrganSheetView(window.location.search);

createRoot(document.getElementById("root")!).render(
  sheet ? <BossSheetStage {...sheet} /> : organSheet ? <OrganSheetStage view={organSheet} /> : shot ? <TutorialShotStage scene={shot} /> : <App />
);

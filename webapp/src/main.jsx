import React from "react";
import { createRoot } from "react-dom/client";
import { MaxUI } from "@maxhub/max-ui";
import "@maxhub/max-ui/dist/styles.css";
import "react-day-picker/dist/style.css";

import App from "./App.jsx";
import "./styles.css";

function detectColorScheme() {
    const cs = window.WebApp?.colorScheme;
    if (cs === "light" || cs === "dark") return cs;
    return window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ? "dark" : "light";
}

function Root() {
    const [colorScheme, setColorScheme] = React.useState(detectColorScheme);
    const themeClass = colorScheme === "dark" ? "theme-dark" : "theme-light";

    React.useEffect(() => {
        const rootEl = document.getElementById("root");
        const htmlEl = document.documentElement;
        const bodyEl = document.body;

        if (rootEl) {
            rootEl.classList.toggle("theme-dark", colorScheme === "dark");
            rootEl.classList.toggle("theme-light", colorScheme !== "dark");
        }
        htmlEl?.classList?.toggle("theme-dark", colorScheme === "dark");
        htmlEl?.classList?.toggle("theme-light", colorScheme !== "dark");
        bodyEl?.classList?.toggle("theme-dark", colorScheme === "dark");
        bodyEl?.classList?.toggle("theme-light", colorScheme !== "dark");
    }, [colorScheme]);

    React.useEffect(() => {
        const mql = window.matchMedia?.("(prefers-color-scheme: dark)");
        if (!mql?.addEventListener) return;
        const onChange = () => setColorScheme(detectColorScheme());
        mql.addEventListener("change", onChange);
        return () => mql.removeEventListener("change", onChange);
    }, []);

    return (
        <MaxUI colorScheme={colorScheme} className={`app-root ${themeClass}`}>
            <App />
        </MaxUI>
    );
}

createRoot(document.getElementById("root")).render(
    <Root />,
);

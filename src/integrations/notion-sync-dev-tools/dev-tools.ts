import { type DevToolbarApp } from "astro";

const notionSyncDevTools: DevToolbarApp = {
  init(canvas, eventTarget) {
    const container = document.createElement("astro-dev-toolbar-window");
    canvas.appendChild(container);

    const header = document.createElement("header");
    container.appendChild(header);
    const heading = document.createElement("h1");
    heading.textContent = "Notion Info";
    heading.style.margin = "0";
    header.appendChild(heading);

    const noNotion = document.createElement("section");
    container.appendChild(noNotion);
    const noNotionParagraph = document.createElement("p");
    noNotionParagraph.textContent =
      "This page doesn't appear to have any Notion content.";
    noNotion.appendChild(noNotionParagraph);

    const yesNotion = document.createElement("section");
    yesNotion.style.display = "none";
    container.appendChild(yesNotion);

    const idParagraph = document.createElement("p");
    yesNotion.appendChild(idParagraph);
    const idParagraphText = document.createTextNode("Notion page ID: ");
    idParagraph.appendChild(idParagraphText);
    const idParagraphId = document.createElement("span");
    idParagraphId.textContent = "Unknown";
    idParagraph.appendChild(idParagraphId);

    const actionsParagraph = document.createElement("p");
    actionsParagraph.style.display = "flex";
    actionsParagraph.style.gap = "0.5em";
    yesNotion.appendChild(actionsParagraph);

    const actionsLink = document.createElement("a");
    actionsLink.rel = "external noreferrer";
    actionsLink.href = "https://notion.so#Unknown";
    actionsLink.target = "_blank";
    actionsParagraph.appendChild(actionsLink);
    const actionsLinkButton = document.createElement(
      "astro-dev-toolbar-button",
    );
    actionsLinkButton.buttonStyle = "purple";
    actionsLinkButton.textContent = "Open in Notion";
    actionsLink.appendChild(actionsLinkButton);

    let syncEnabled = true;
    const syncButton = document.createElement("astro-dev-toolbar-button");
    syncButton.buttonStyle = "gray";
    syncButton.textContent = "Sync from Notion";
    syncButton.addEventListener("click", () => {
      if (!syncEnabled) {
        return;
      }

      syncEnabled = false;

      if (import.meta.hot) {
        import.meta.hot.send("sthom-notion-sync:sync", {
          pageId: idParagraphId.textContent,
        });
      }
    });
    actionsParagraph.appendChild(syncButton);

    if (import.meta.hot) {
      import.meta.hot.on("sthom-notion-sync:sync-started", () => {
        syncButton.buttonStyle = "outline";
      });
      import.meta.hot.on("sthom-notion-sync:sync-complete", () => {
        syncEnabled = true;
        syncButton.buttonStyle = "gray";

        window.location.reload();
      });
    }

    eventTarget.addEventListener("app-toggled", (event) => {
      if ((event as CustomEvent<{ state: boolean }>).detail.state) {
        const pageIdElement = document.querySelector("#DEV-notion-page-id");
        if (!pageIdElement) {
          noNotion.style.display = "block";
          yesNotion.style.display = "none";
        } else {
          noNotion.style.display = "none";
          yesNotion.style.display = "block";

          const pageId = pageIdElement.textContent || "";

          idParagraphId.textContent = pageId;
          actionsLink.href = `https://notion.so/${pageId.replace(/-/g, "")}`;
        }
      }
    });
  },
};

export default notionSyncDevTools;

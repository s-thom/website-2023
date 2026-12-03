import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { JSX } from "react/jsx-runtime";
import sharp from "sharp";
import type { GenerateOgImageOptions } from ".";
import {
  OG_IMAGE_HEIGHT,
  OG_IMAGE_WIDTH,
  OG_SAFE_HEIGHT,
  OG_SAFE_WIDTH,
} from "./constants";

const BIG_BOX_PADDING_AMOUNT = 50;

const ADD_DEBUG_BOXES: boolean = false;

let profileImageUrl: Promise<string> | undefined;
function getProfileImageUrl(): Promise<string> {
  profileImageUrl ??= readFile(
    join(process.cwd(), "src/resources/profile-2023.jpg"),
    { encoding: "base64" },
  ).then((data) => `data:image/jpeg;base64,${data}`);
  return profileImageUrl;
}

function toChildren(...children: JSX.Element[]) {
  return children.filter(Boolean).flatMap((c) => c);
}

function BigBox({ children }: React.PropsWithChildren) {
  return (
    <div
      style={{
        position: "absolute",
        top: (OG_IMAGE_HEIGHT - OG_SAFE_HEIGHT) / 2,
        left: (OG_IMAGE_WIDTH - OG_SAFE_WIDTH) / 2,
        width: OG_SAFE_WIDTH,
        height: OG_SAFE_HEIGHT,
        boxSizing: "border-box",
        padding: BIG_BOX_PADDING_AMOUNT,
        borderWidth: 3,
        borderColor: "#ffffff",
        borderStyle: "solid",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        color: "#ffffff",
      }}
    >
      {children}
    </div>
  );
}

async function SiteContent() {
  const profileImageUrl = await getProfileImageUrl();

  return (
    <BigBox>
      <img
        src={profileImageUrl}
        alt=""
        width={128}
        height={128}
        style={{ borderRadius: "50%", marginBottom: "32px" }}
      />
      <h1
        style={{
          fontFamily: "Parclo Serif Ultra",
          fontStyle: "italic",
          fontWeight: 900,
          fontSize: "72px",
          margin: "16px",
          lineHeight: "72px",
        }}
      >
        Stuart Thomson
      </h1>
      <p style={{ fontSize: "32px", margin: "8px", lineHeight: "32px" }}>
        Software Developer | Human Being
      </p>
    </BigBox>
  );
}

async function PageContent(title: string) {
  const profileImageUrl = await getProfileImageUrl();

  return (
    <BigBox>
      <div
        style={{
          flexGrow: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "space-between",
          color: "#ffffff",
        }}
      >
        <div
          style={{
            width: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
          }}
        >
          <img
            src={profileImageUrl}
            alt=""
            width={76}
            height={76}
            style={{ borderRadius: "50%", marginRight: "32px" }}
          />
          <h1
            style={{
              fontFamily: "Parclo Serif Ultra",
              fontStyle: "italic",
              fontWeight: 900,
              fontSize: "56px",
              margin: 0,
            }}
          >
            Stuart Thomson
          </h1>
        </div>
        <h2
          style={{
            fontWeight: 700,
            fontSize: "64px",
            lineHeight: 1.1,
            alignSelf: "flex-end",
            margin: 16,
          }}
        >
          {title}
        </h2>
      </div>
    </BigBox>
  );
}

async function Background(
  backgroundImage: GenerateOgImageOptions["backgroundImage"],
) {
  if (!backgroundImage) {
    return (
      <div
        style={{
          position: "absolute",
          width: OG_IMAGE_WIDTH,
          height: OG_IMAGE_HEIGHT,
          backgroundColor: "#181818",
        }}
      />
    );
  }

  const jpeg = await sharp(backgroundImage)
    .resize({ width: OG_IMAGE_WIDTH, withoutEnlargement: true })
    .jpeg()
    .toBuffer();
  const backgroundImageUrl = `data:image/jpeg;base64,${jpeg.toString("base64")}`;

  return toChildren(
    <img
      src={backgroundImageUrl}
      alt=""
      width={OG_IMAGE_WIDTH}
      height={OG_IMAGE_HEIGHT}
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        objectFit: "cover",
      }}
    />,
    <div
      style={{
        position: "absolute",
        width: OG_IMAGE_WIDTH,
        height: OG_IMAGE_HEIGHT,
        backgroundColor: "rgba(0,0,0,0.8)",
      }}
    />,
  );
}

function debugBoxes() {
  return (
    <div
      style={{
        display: "flex",
        position: "absolute",
        width: OG_IMAGE_WIDTH,
        height: OG_IMAGE_HEIGHT,
        top: 0,
        left: 0,
      }}
    >
      <div
        style={{
          position: "absolute",
          width: 800,
          height: 600,
          top: (OG_IMAGE_HEIGHT - 600) / 2,
          left: (OG_IMAGE_WIDTH - 800) / 2,
          border: "2px solid white",
          color: "white",
        }}
      >
        800x600
      </div>
    </div>
  );
}

export async function buildOgImageJsx(options: GenerateOgImageOptions) {
  let content: JSX.Element | null = null;
  switch (options.layout) {
    case "site":
      content = await SiteContent();
      break;
    case "page":
    case "blog":
      content = await PageContent(options.title);
      break;
    default:
  }

  return (
    <div
      style={{
        position: "relative",
        width: OG_IMAGE_WIDTH,
        height: OG_IMAGE_HEIGHT,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: "Parclo Serif",
        fontWeight: 400,
      }}
    >
      {await Background(options.backgroundImage)}
      {content}
      {ADD_DEBUG_BOXES && debugBoxes()}
    </div>
  );
}

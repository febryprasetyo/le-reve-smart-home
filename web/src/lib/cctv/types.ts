export type CctvCamera = {
  id: string;
  entityId: string;
  label: string;
  frigate: string | null;
  haPrefix: string;
};

export type CctvMode = "frigate" | "ha" | "demo";

export type CctvStatus = {
  mode: CctvMode;
  remote: boolean;
  version: string | null;
  cameras: (CctvCamera & { ptz: boolean; audio: boolean; online: boolean })[];
};

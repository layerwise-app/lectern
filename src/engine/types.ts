/** Shared types of the engine: the outline model, the scene, and themes. */

export type FaceId = string;

/** Visible text whose characters map 1:1 to the source, starting at `from`. */
export type Inline = {
  text: string;
  from: number;
  b?: boolean;
  i?: boolean;
  code?: boolean;
  href?: string;
};

export type ListItem = {
  inl: Inline[];
  level: number;
  /** "Lead: rest" and "**Lead** rest" are set as a heading with its text. */
  head?: Inline[];
  body?: Inline[];
  /** What stands between them when they share a line. */
  sep?: string;
  pic?: Picture;
};

export type Picture = {
  t: 'picture';
  ref: string;
  alt: string;
  caption: Inline[];
  fx: number;
  fy: number;
  from: number;
  to: number;
};

export type ChartKind = 'bar' | 'line' | 'share' | 'dots';

export type Block =
  | { t: 'text'; inl: Inline[]; tight: boolean; from: number; to: number }
  | { t: 'sub'; inl: Inline[]; from: number; to: number }
  | {
      t: 'list';
      ordered: boolean;
      items: ListItem[];
      from: number;
      to: number;
    }
  | {
      t: 'figures';
      items: { value: Inline[]; label: Inline[] }[];
      from: number;
      to: number;
    }
  | {
      t: 'timeline';
      items: { date: Inline[]; inl: Inline[] }[];
      from: number;
      to: number;
    }
  | {
      t: 'quote';
      inl: Inline[];
      source: Inline[];
      from: number;
      to: number;
    }
  | Picture
  | {
      t: 'table';
      head: Inline[][];
      rows: Inline[][][];
      numeric: boolean[];
      chart: ChartKind | null;
      from: number;
      to: number;
    }
  | {
      t: 'code';
      lang: string;
      marks: number[];
      lines: Inline[];
      from: number;
      to: number;
    }
  | {
      t: 'compare';
      sides: { head: Inline[]; blocks: Block[] }[];
      from: number;
      to: number;
    };

export type Slide = {
  index: number;
  /** Source range, without the lines of dashes around it. */
  from: number;
  to: number;
  title: Inline[] | null;
  titleRange: [number, number] | null;
  kicker: Inline[] | null;
  blocks: Block[];
  notes: string;
  /** Where the "Notes" line starts, or -1. */
  notesFrom: number;
  pin: string | null;
  seconds: number | null;
};

export type DeckMeta = {
  title: string;
  theme: string;
  format: FormatId;
  minutes: number | null;
  paper: string | null;
  accent: string | null;
  display: string | null;
  text: string | null;
};

export type Deck = { meta: DeckMeta; slides: Slide[] };

export type FormatId = '16:9' | '4:3' | '9:16';

export type Run = {
  text: string;
  face: FaceId;
  color: string;
  /** Offset from the start of the line, in px. */
  x: number;
  from: number;
  href?: string;
};

export type Line = { x: number; y: number; w: number; runs: Run[] };

export type TextItem = {
  t: 'text';
  /** What the text is, for exports and assistive tech. */
  role: 'title' | 'text' | 'label' | 'figure' | 'chart' | 'code' | 'furniture';
  x: number;
  y: number;
  w: number;
  h: number;
  size: number;
  lh: number;
  track: number;
  align: 'left' | 'center' | 'right';
  lines: Line[];
  /** Background the text sits on, used to check contrast. */
  on: string;
};

export type Item =
  | TextItem
  | {
      t: 'rect';
      x: number;
      y: number;
      w: number;
      h: number;
      fill: string;
      chart?: boolean;
      /** Large color areas move with the theme's motion. */
      panel?: boolean;
    }
  | {
      t: 'path';
      x: number;
      y: number;
      w: number;
      h: number;
      d: string;
      fill?: string;
      stroke?: string;
      sw?: number;
      dash?: string;
      chart?: boolean;
      panel?: boolean;
    }
  | {
      t: 'image';
      ref: string;
      alt: string;
      x: number;
      y: number;
      w: number;
      h: number;
      fx: number;
      fy: number;
      fit: 'cover' | 'contain';
      treat: Treatment;
      /** Corners of the cut, in fractions of the box. */
      clip?: [number, number][];
      /** Even tone laid over the picture so text on it stays readable. */
      shade?: { color: string; alpha: number };
    };

export type Scene = {
  w: number;
  h: number;
  bg: string;
  items: Item[];
  /** Name of the setting that made it. */
  setting: string;
  score: number;
  bodySize: number;
};

export type Treatment = {
  kind: 'color' | 'duotone' | 'halftone' | 'mono' | 'scan';
  dark: string;
  light: string;
  accent: string;
};

export type PictureInfo = {
  w: number;
  h: number;
  /** 16 x 16 grid of relative luminance, 2 digits each (00 to 99). */
  lum: string;
  /** Line drawings are inked in the theme's colors. */
  drawing?: boolean;
};

export type Pictures = Record<string, PictureInfo | undefined>;

export type Palette = {
  bg: string;
  ink: string;
  soft: string;
  rule: string;
  accent: string;
  /** Accent that is readable as text on bg. */
  accentText: string;
  panel: string;
  onPanel: string;
};

export type FontSet = {
  display: FaceId;
  text: FaceId;
  bold: FaceId;
  italic: FaceId;
  label: FaceId;
  code: FaceId;
};

export type FrameId =
  | 'cover'
  | 'top'
  | 'rail'
  | 'foot'
  | 'split'
  | 'band'
  | 'bleed'
  | 'left'
  | 'right'
  | 'strip'
  | 'sill'
  | 'plate'
  | 'poster'
  | 'low'
  | 'center'
  | 'reverse'
  | 'quiet'
  | 'band';

export type Theme = {
  id: string;
  name: string;
  /** One line that says what it is good for. */
  note: string;
  fonts: FontSet;
  colors: { paper: string; ink: string; accent: string };
  /** The colorway of a slide; themes may alternate. */
  ground: (o: {
    paper: string;
    ink: string;
    accent: string;
    index: number;
    reverse: boolean;
    custom: boolean;
  }) => { bg: string; ink: string; accent: string; panel: string };
  grid: { mx: number; top: number; bottom: number; cols: number; gap: number };
  title: {
    align: 'left' | 'center';
    max: number;
    head: number;
    lh: number;
    track: number;
    caps: boolean;
    /** Each line is sized to fill the measure, like wood type. */
    justify: boolean;
  };
  body: { max: number; lh: number; align: 'left' | 'center' };
  label: { track: number; caps: boolean; size: number };
  rule: { thin: number; thick: number };
  list: 'dash' | 'roman' | 'square' | 'bar' | 'none' | 'number';
  picture: {
    kind: Treatment['kind'];
    /** How a picture meets the page. */
    edge: 'flush' | 'plate' | 'ticks' | 'block' | 'cut';
  };
  chart: 'solid' | 'engraved' | 'instrument' | 'block' | 'hairline' | 'units';
  motion: {
    kind: 'push' | 'dissolve' | 'scan' | 'roll' | 'curtain' | 'pieces';
    ms: number;
    ease: string;
    glide: number;
  };
  prefer: Partial<Record<FrameId, number>>;
};

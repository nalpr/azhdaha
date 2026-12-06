import { bind } from "./bind";
import { breath } from "./breath";
import { heart } from "./heart";
import { lair } from "./lair";
import { spine } from "./spine";
import { unleash } from "./unleash";
import { vein } from "./vein";
import type { Level } from "./types";

export const levels: readonly Level[] = [spine, bind, heart, breath, vein, lair, unleash];

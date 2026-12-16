import type { Rule } from "../types.ts";
import { placeholderStub } from "./SLOP001-placeholder-stub.ts";
import { emptyCatch } from "./SLOP002-empty-catch.ts";
import { restatingComment } from "./SLOP003-restating-comment.ts";
import { debugLeftover } from "./SLOP004-debug-leftover.ts";
import { placeholderCopy } from "./SLOP005-placeholder-copy.ts";
import { commentedOutCode } from "./SLOP006-commented-out-code.ts";
import { genericError } from "./SLOP007-generic-error.ts";
import { duplicatedBlock } from "./SLOP008-duplicated-block.ts";
import { todoMarker } from "./SLOP009-todo-marker.ts";
import { magicFallback } from "./SLOP010-magic-fallback.ts";

export const ALL_RULES: Rule[] = [
  placeholderStub,
  emptyCatch,
  restatingComment,
  debugLeftover,
  placeholderCopy,
  commentedOutCode,
  genericError,
  duplicatedBlock,
  todoMarker,
  magicFallback,
];

export const RULES_BY_ID = new Map(ALL_RULES.map((rule) => [rule.id, rule]));

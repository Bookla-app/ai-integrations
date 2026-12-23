// Emits bookla-client.js from bookla-client.ts: TypeScript's own transpiler strips the types,
// and a transformer writes them back as JSDoc, so editors and agents still see them in plain JS.
//
// The converter handles the constructs the client uses and refuses anything else, so a
// change to the .ts that it cannot express fails the build instead of losing types silently.

import ts from "typescript";

const GENERATED_NOTE =
  "// Generated from bookla-client.ts by the Bookla skills build. Types are in JSDoc comments.\n" +
  "// Use it as an ES module: import { createBooklaClient } from './bookla-client.js'\n";

const printer = ts.createPrinter({ removeComments: true, newLine: ts.NewLineKind.LineFeed });

/**
 * Turns the client's TypeScript source into an ES module with JSDoc types.
 * @param {string} source The .ts source.
 * @param {string} [fileName] For error messages.
 * @returns {string} The .js source.
 */
export function emitClientJs(source, fileName = "bookla-client.ts") {
  const result = ts.transpileModule(source, {
    fileName,
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.ESNext,
      removeComments: false,
      useDefineForClassFields: false,
      newLine: ts.NewLineKind.LineFeed,
    },
    transformers: { before: [jsdocTransformer] },
  });
  const errors = (result.diagnostics ?? []).filter((d) => d.category === ts.DiagnosticCategory.Error);
  if (errors.length) {
    throw new Error(
      `${fileName}: ${errors.map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n")).join("; ")}`,
    );
  }
  const out = result.outputText.replace(/\n{3,}/g, "\n\n");
  // Keep a leading /*! header first, then the generated note.
  const header = /^\/\*![\s\S]*?\*\/\n/.exec(out);
  if (header) return header[0] + GENERATED_NOTE + out.slice(header[0].length);
  return GENERATED_NOTE + out;
}

/** @param {ts.TransformationContext} context */
function jsdocTransformer(context) {
  return (sourceFile) => {
    /** @param {ts.Node} node */
    const visit = (node) => {
      if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) return castToJsdoc(node, sourceFile, visit);
      if (ts.isTypeAssertionExpression(node) || ts.isNonNullExpression(node)) {
        throw new Error(`${node.getText(sourceFile)}: use "as" casts, not <T>x or x!`);
      }
      if (ts.isInterfaceDeclaration(node)) return interfaceToTypedef(node, sourceFile);
      if (ts.isTypeAliasDeclaration(node)) return aliasToTypedef(node, sourceFile);
      if (ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node) || ts.isConstructorDeclaration(node)) {
        if (node.body) annotateFunction(node, node, sourceFile);
      } else if (ts.isPropertyAssignment(node) && isFunctionExpressionLike(node.initializer)) {
        annotateFunction(node, node.initializer, sourceFile);
      } else if (ts.isVariableStatement(node)) {
        annotateVariable(node, sourceFile);
      } else if (ts.isPropertyDeclaration(node) && node.type) {
        // Class fields without initializers are erased; the constructor's @param tags carry their types.
      }
      return ts.visitEachChild(node, visit, context);
    };
    return ts.visitNode(sourceFile, visit);
  };
}

/**
 * Turns `x as T`, `x as const` and `x satisfies T` into JSDoc casts: `/** @type {T} *\/ (x)`.
 * @param {ts.AsExpression | ts.SatisfiesExpression} node
 * @param {ts.SourceFile} sourceFile
 * @param {(node: ts.Node) => ts.Node} visit
 */
function castToJsdoc(node, sourceFile, visit) {
  const inner = /** @type {ts.Expression} */ (ts.visitNode(node.expression, visit));
  const tag = ts.isSatisfiesExpression(node) ? "@satisfies" : "@type";
  const type = ts.isAsExpression(node) && ts.isConstTypeReference(node.type) ? "const" : typeText(node.type, sourceFile);
  const paren = ts.factory.createParenthesizedExpression(inner);
  ts.addSyntheticLeadingComment(paren, ts.SyntaxKind.MultiLineCommentTrivia, `* ${tag} {${type}} `, false);
  return paren;
}

/** @param {ts.Node | undefined} node */
function isFunctionExpressionLike(node) {
  return !!node && (ts.isArrowFunction(node) || ts.isFunctionExpression(node));
}

/**
 * Collapses a type node to one line of TypeScript-flavoured JSDoc type text, without comments.
 * @param {ts.TypeNode} type
 * @param {ts.SourceFile} sourceFile
 */
function typeText(type, sourceFile) {
  return printer
    .printNode(ts.EmitHint.Unspecified, type, sourceFile)
    .replace(/\s+/g, " ")
    .replace(/;\s*}/g, " }")
    .trim();
}

/**
 * Reads the JSDoc comment written just before a node.
 * @param {ts.Node} node
 * @param {ts.SourceFile} sourceFile
 * @returns {{ description: string[], params: Map<string, string>, otherTags: string[], returns: string, found: boolean }}
 */
function readJsdoc(node, sourceFile) {
  const ranges = ts.getLeadingCommentRanges(sourceFile.text, node.pos) ?? [];
  const docs = ranges.filter((r) => sourceFile.text.startsWith("/**", r.pos) && !sourceFile.text.startsWith("/**/", r.pos));
  const result = { description: [], params: new Map(), otherTags: [], returns: [], found: docs.length > 0 };
  if (!docs.length) return result;
  const raw = sourceFile.text.slice(docs[docs.length - 1].pos + 3, docs[docs.length - 1].end - 2);
  const lines = raw.split("\n").map((l) => l.replace(/^\s*\*? ?/, "").trimEnd());
  /** @type {string[] | null} */
  let current = null;
  for (const line of lines) {
    const tag = /^@(\w+)\s*(.*)$/.exec(line.trim());
    if (tag) {
      if (tag[1] === "param") {
        const m = /^(?:\{[^}]*\}\s*)?(\[?[\w$]+)\]?\s*(.*)$/.exec(tag[2]);
        if (!m) throw new Error(`Cannot read @param tag: ${line}`);
        current = [m[2]];
        result.params.set(m[1].replace(/^\[/, ""), current);
      } else if (tag[1] === "returns" || tag[1] === "return") {
        current = [tag[2].replace(/^\{[^}]*\}\s*/, "")];
        result.returns = current;
      } else if (tag[1] === "template") {
        current = null;
      } else {
        current = [line.trim()];
        result.otherTags.push(current);
      }
    } else if (current) {
      if (line.trim()) current.push(line.trim());
    } else {
      result.description.push(line);
    }
  }
  while (result.description.length && !result.description[0].trim()) result.description.shift();
  while (result.description.length && !result.description[result.description.length - 1].trim()) {
    result.description.pop();
  }
  result.params = new Map([...result.params].map(([k, v]) => [k, v.join(" ")]));
  result.otherTags = result.otherTags.map((t) => t.join(" "));
  result.returns = result.returns.join(" ").trim();
  return result;
}

/**
 * Replaces the node's own JSDoc with a synthetic one, keeping any other leading comments.
 * @param {ts.Node} node
 * @param {ts.SourceFile} sourceFile
 * @param {string[]} lines The comment's lines, without the leading " * ".
 */
function setJsdoc(node, sourceFile, lines) {
  const ranges = ts.getLeadingCommentRanges(sourceFile.text, node.pos) ?? [];
  ts.setEmitFlags(node, ts.getEmitFlags(node) | ts.EmitFlags.NoLeadingComments);
  for (const r of ranges) {
    const text = sourceFile.text.slice(r.pos, r.end);
    if (text.startsWith("/**") && !text.startsWith("/**/")) continue;
    if (r.kind === ts.SyntaxKind.SingleLineCommentTrivia) {
      ts.addSyntheticLeadingComment(node, r.kind, text.slice(2), true);
    } else {
      ts.addSyntheticLeadingComment(node, r.kind, text.slice(2, -2), r.hasTrailingNewLine);
    }
  }
  const text =
    lines.length === 1 ? `* ${lines[0]} ` : `*\n${lines.map((l) => (l ? ` * ${l}` : " *")).join("\n")}\n `;
  ts.addSyntheticLeadingComment(node, ts.SyntaxKind.MultiLineCommentTrivia, text, true);
}

/**
 * @param {ts.InterfaceDeclaration} node
 * @param {ts.SourceFile} sourceFile
 */
function interfaceToTypedef(node, sourceFile) {
  if (node.heritageClauses?.length) throw new Error(`interface ${node.name.text}: "extends" is not supported`);
  if (node.typeParameters?.length) throw new Error(`interface ${node.name.text}: type parameters are not supported`);
  const doc = readJsdoc(node, sourceFile);
  const lines = [...doc.description, `@typedef {object} ${node.name.text}`];
  for (const member of node.members) {
    if (!ts.isPropertySignature(member) || !member.type || !member.name || !ts.isIdentifier(member.name)) {
      throw new Error(`interface ${node.name.text}: only plain properties with types are supported`);
    }
    const name = member.name.text;
    const memberDoc = readJsdoc(member, sourceFile).description.join(" ").trim();
    const label = member.questionToken ? `[${name}]` : name;
    lines.push(`@property {${typeText(member.type, sourceFile)}} ${label}${memberDoc ? ` ${memberDoc}` : ""}`);
  }
  const replacement = ts.factory.createNotEmittedStatement(node);
  setJsdoc(replacement, sourceFile, lines);
  return replacement;
}

/**
 * @param {ts.TypeAliasDeclaration} node
 * @param {ts.SourceFile} sourceFile
 */
function aliasToTypedef(node, sourceFile) {
  if (node.typeParameters?.length) throw new Error(`type ${node.name.text}: type parameters are not supported`);
  const doc = readJsdoc(node, sourceFile);
  const lines = [...doc.description, `@typedef {${typeText(node.type, sourceFile)}} ${node.name.text}`];
  const replacement = ts.factory.createNotEmittedStatement(node);
  setJsdoc(replacement, sourceFile, lines);
  return replacement;
}

/**
 * Writes @template, @param and @returns tags from a function's type annotations.
 * @param {ts.Node} target The node the comment goes on.
 * @param {ts.SignatureDeclaration} fn The function.
 * @param {ts.SourceFile} sourceFile
 */
function annotateFunction(target, fn, sourceFile) {
  const typed = fn.parameters.some((p) => p.type) || !!fn.type;
  if (!typed) return;
  const doc = readJsdoc(target, sourceFile);
  const lines = [...doc.description];
  for (const tag of doc.otherTags) lines.push(tag);
  for (const tp of fn.typeParameters ?? []) {
    const constraint = tp.constraint ? `{${typeText(tp.constraint, sourceFile)}} ` : "";
    const name = tp.default ? `[${tp.name.text}=${typeText(tp.default, sourceFile)}]` : tp.name.text;
    lines.push(`@template ${constraint}${name}`);
  }
  for (const param of fn.parameters) {
    if (!ts.isIdentifier(param.name)) throw new Error("destructured parameters are not supported");
    if (param.dotDotDotToken) throw new Error("rest parameters are not supported");
    if (!param.type) throw new Error(`parameter ${param.name.text} has no type`);
    const name = param.name.text;
    const optional = param.questionToken || param.initializer;
    const label = optional ? `[${name}]` : name;
    const description = doc.params.get(name);
    lines.push(`@param {${typeText(param.type, sourceFile)}} ${label}${description ? ` ${description}` : ""}`);
  }
  if (!ts.isConstructorDeclaration(fn) && (fn.type || doc.returns)) {
    const type = fn.type ? `{${typeText(fn.type, sourceFile)}}` : "";
    lines.push(["@returns", type, doc.returns].filter(Boolean).join(" "));
  }
  setJsdoc(target, sourceFile, lines);
}

/**
 * Adds @type to `const x: T = ...`, and function tags to `const f = (a: A): R => ...`.
 * @param {ts.VariableStatement} node
 * @param {ts.SourceFile} sourceFile
 */
function annotateVariable(node, sourceFile) {
  const declarations = node.declarationList.declarations;
  if (declarations.length !== 1) return;
  const decl = declarations[0];
  if (decl.initializer && isFunctionExpressionLike(decl.initializer)) {
    annotateFunction(node, decl.initializer, sourceFile);
  } else if (decl.type) {
    const doc = readJsdoc(node, sourceFile);
    setJsdoc(node, sourceFile, [...doc.description, `@type {${typeText(decl.type, sourceFile)}}`]);
  }
}

/* eslint-disable */
const { TsJestTransformer } = require("ts-jest");

const cjsTransformer = new TsJestTransformer({
  tsconfig: {
    allowJs: true,
    module: "commonjs",
    moduleResolution: "node10",
    esModuleInterop: true,
    allowSyntheticDefaultImports: true,
  },
});

module.exports = {
  process(sourceText, sourcePath, options) {
    if (
      sourcePath.includes("node_modules") &&
      sourceText.includes("import.meta")
    ) {
      sourceText = sourceText.replace(
        /\b(?:const|let|var)\s+require\s*=\s*createRequire\(\s*import\.meta\.url\s*\)\s*;?/g,
        "/* cjs require available */",
      );
      sourceText = sourceText
        .replace(
          /createRequire\(\s*import\.meta\.url\s*\)/g,
          "createRequire(__filename)",
        )
        .replace(/import\.meta\.url/g, "__filename")
        .replace(/import\.meta/g, "undefined");
    }
    return cjsTransformer.process(sourceText, sourcePath, options);
  },
  getCacheKey(sourceText, sourcePath, options) {
    return cjsTransformer.getCacheKey(sourceText, sourcePath, options);
  },
};

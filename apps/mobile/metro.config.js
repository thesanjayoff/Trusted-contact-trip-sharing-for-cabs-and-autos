const { getDefaultConfig } = require("expo/metro-config");
const path = require("node:path");

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, "../..");

const config = getDefaultConfig(projectRoot);

// pnpm hoists nothing by default and links workspace packages via symlinks;
// Metro needs to know about both to resolve @payana/core.
config.watchFolders = [workspaceRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, "node_modules"),
  path.resolve(workspaceRoot, "node_modules"),
];
config.resolver.unstable_enableSymlinks = true;
config.resolver.disableHierarchicalLookup = false;

// Source imports use explicit ".js" extensions (correct ESM style for the
// .ts files themselves, and what tsc's "Bundler" resolution expects) but
// Metro's resolver, unlike tsc, won't map a literal ".js" specifier onto a
// same-named ".ts"/".tsx" file. Retry failed ".js" relative imports against
// the TypeScript source instead of rewriting every import in the app.
config.resolver.resolveRequest = (context, moduleName, platform) => {
  try {
    return context.resolveRequest(context, moduleName, platform);
  } catch (error) {
    if (moduleName.startsWith(".") && moduleName.endsWith(".js")) {
      const withoutExt = moduleName.slice(0, -3);
      for (const ext of [".tsx", ".ts"]) {
        try {
          return context.resolveRequest(context, withoutExt + ext, platform);
        } catch {
          // try the next extension
        }
      }
    }
    throw error;
  }
};

module.exports = config;

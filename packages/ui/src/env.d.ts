// Asset imports the bundler resolves to URLs or side effects.
declare module "*.css";
declare module "*.svg";
declare module "*.png";
declare module "*.webp";
declare module "*.woff2";
declare module "*?raw" {
  const text: string;
  export default text;
}

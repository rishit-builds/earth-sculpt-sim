import { Fragment, jsxDEV as reactJsxDEV } from "react/jsx-dev-runtime?original";

const R3F_HOST_ELEMENTS = new Set([
  "ambientLight",
  "boxGeometry",
  "bufferAttribute",
  "bufferGeometry",
  "circleGeometry",
  "color",
  "coneGeometry",
  "cylinderGeometry",
  "directionalLight",
  "dodecahedronGeometry",
  "fog",
  "group",
  "gridHelper",
  "hemisphereLight",
  "icosahedronGeometry",
  "instancedMesh",
  "mesh",
  "meshBasicMaterial",
  "meshPhysicalMaterial",
  "meshStandardMaterial",
  "octahedronGeometry",
  "planeGeometry",
  "pointLight",
  "points",
  "pointsMaterial",
  "primitive",
  "ringGeometry",
  "sphereGeometry",
  "spotLight",
  "torusGeometry",
]);

type JsxDevArguments = Parameters<typeof reactJsxDEV>;

export { Fragment };

export function jsxDEV(...args: JsxDevArguments) {
  const [type, props, key, isStatic, source, self] = args;
  const isR3FHostElement = typeof type === "string" && R3F_HOST_ELEMENTS.has(type);
  const isReactComponent = typeof type !== "string";

  if (
    (isR3FHostElement || isReactComponent) &&
    props !== null &&
    typeof props === "object" &&
    Object.prototype.hasOwnProperty.call(props, "data-tsd-source")
  ) {
    const cleanProps = { ...(props as Record<string, unknown>) };
    delete cleanProps["data-tsd-source"];
    return reactJsxDEV(type, cleanProps, key, isStatic, source, self);
  }

  return reactJsxDEV(...args);
}
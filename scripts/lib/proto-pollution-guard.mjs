export const PROTO_GUARD_ENV = "SEADEX_PROTO_GUARD_REEXEC";

export function hasProtoAccessor() {
  return Object.getOwnPropertyDescriptor(Object.prototype, "__proto__") !== undefined;
}

export function planProtoGuard({ protoAccessorPresent, env = {}, execArgv = [], scriptPath, args = [] }) {
  if (!protoAccessorPresent) {
    return { action: "continue" };
  }

  if (env[PROTO_GUARD_ENV] === "1") {
    return {
      action: "fail",
      message:
        "Refusing to parse the upstream workbook: --disable-proto=delete did not remove " +
        "Object.prototype.__proto__, so ExcelJS prototype-pollution flaws would stay reachable.",
    };
  }

  return {
    action: "reexec",
    nodeArgs: [
      ...execArgv.filter((arg) => !arg.startsWith("--disable-proto")),
      "--disable-proto=delete",
      scriptPath,
      ...args,
    ],
    env: { ...env, [PROTO_GUARD_ENV]: "1" },
  };
}

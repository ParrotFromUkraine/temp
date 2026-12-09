// Safe recursive-descent formula engine for garment construction values.
(() => {
  const functions = {
    abs: Math.abs,
    acos: Math.acos,
    asin: Math.asin,
    atan: Math.atan,
    cos: Math.cos,
    sin: Math.sin,
    tan: Math.tan,
    sqrt: Math.sqrt,
    round: (value, digits = 0) => {
      const factor = Math.pow(10, digits);
      return Math.round(value * factor) / factor;
    },
    ceil: Math.ceil,
    floor: Math.floor,
    min: (...values) => Math.min(...values),
    max: (...values) => Math.max(...values),
    pi: () => Math.PI
  };

  function tokenize(expression) {
    const source = String(expression).trim().replace(/(\d),(\d)/g, "$1.$2");
    if (!source) throw new Error("Выражение пустое");
    const tokens = [];
    let index = 0;
    while (index < source.length) {
      const char = source[index];
      if (/\s/.test(char)) { index++; continue; }
      if (/[0-9.]/.test(char)) {
        const match = source.slice(index).match(/^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/);
        if (!match) throw new Error("Некорректное число");
        tokens.push({ type: "number", value: Number(match[0]) });
        index += match[0].length;
      } else if (/[A-Za-zА-Яа-я_]/.test(char)) {
        const match = source.slice(index).match(/^[A-Za-zА-Яа-я_][A-Za-zА-Яа-я0-9_]*/);
        tokens.push({ type: "name", value: match[0] });
        index += match[0].length;
      } else if ("+-*/^%(),".includes(char)) {
        tokens.push({ type: char === "," ? "comma" : char === "(" || char === ")" ? "paren" : "operator", value: char });
        index++;
      } else {
        throw new Error(`Недопустимый символ: ${char}`);
      }
    }
    tokens.push({ type: "end" });
    return tokens;
  }

  function evaluate(expression, variables = {}) {
    const tokens = tokenize(expression);
    let index = 0;
    const peek = () => tokens[index];
    const consume = (type, value) => {
      const token = peek();
      if (token.type === type && (value === undefined || token.value === value)) { index++; return token; }
      return null;
    };

    function parsePrimary() {
      const number = consume("number");
      if (number) return number.value;
      const name = consume("name");
      if (name) {
        const key = name.value.toLowerCase();
        if (consume("paren", "(")) {
          if (!Object.prototype.hasOwnProperty.call(functions, key)) throw new Error(`Неизвестная функция: ${name.value}`);
          const args = [];
          if (!consume("paren", ")")) {
            args.push(parseExpression());
            while (consume("comma")) args.push(parseExpression());
            if (!consume("paren", ")")) throw new Error("Ожидается закрывающая скобка");
          }
          const value = functions[key](...args);
          if (!Number.isFinite(value)) throw new Error(`Функция ${name.value} дала неверный результат`);
          return value;
        }
        if (key === "pi") return Math.PI;
        if (!Object.prototype.hasOwnProperty.call(variables, key)) throw new Error(`Неизвестная переменная: ${name.value}`);
        const value = variables[key];
        if (!Number.isFinite(value)) throw new Error(`Переменная ${name.value} не вычислена`);
        return value;
      }
      if (consume("paren", "(")) {
        const value = parseExpression();
        if (!consume("paren", ")")) throw new Error("Ожидается закрывающая скобка");
        return value;
      }
      throw new Error("Ожидается число, переменная или функция");
    }

    function parseUnary() {
      if (consume("operator", "+")) return parseUnary();
      if (consume("operator", "-")) return -parseUnary();
      return parsePower();
    }

    function parsePower() {
      const left = parsePrimary();
      if (consume("operator", "^")) return Math.pow(left, parseUnary());
      return left;
    }

    function parseTerm() {
      let value = parseUnary();
      while (peek().type === "operator" && (peek().value === "*" || peek().value === "/" || peek().value === "%")) {
        const operator = consume("operator").value;
        const right = parseUnary();
        if (operator === "*" ) value *= right;
        if (operator === "/" ) {
          if (right === 0) throw new Error("Деление на ноль");
          value /= right;
        }
        if (operator === "%" ) value %= right;
      }
      return value;
    }

    function parseExpression() {
      let value = parseTerm();
      while (peek().type === "operator" && (peek().value === "+" || peek().value === "-")) {
        const operator = consume("operator").value;
        const right = parseTerm();
        value = operator === "+" ? value + right : value - right;
      }
      return value;
    }

    const value = parseExpression();
    if (!consume("end")) throw new Error("Лишний символ в выражении");
    if (!Number.isFinite(value)) throw new Error("Выражение дало неверный результат");
    return value;
  }

  window.GarmentFormulas = { evaluate, functions: Object.keys(functions), tokenize };
})();

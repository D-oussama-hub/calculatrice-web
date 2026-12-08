const $ = (id) => document.getElementById(id);
let expr = "";
let done = false; // vrai juste après "="
let history = load("history", []);

function load(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
}
function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

// Affichage avec les symboles français
const pretty = (s) =>
    s.replace(/\*/g, "×").replace(/\//g, "÷").replace(/-/g, "−").replace(/\./g, ",");

// Évaluation sûre (sans eval ni Function)
function evaluate(source) {
    let i = 0;
    const eat = (c) => source[i] === c && ++i;

    function sum() {
        let v = product();
        while (true) {
            if (eat("+")) v += product();
            else if (eat("-")) v -= product();
            else return v;
        }
    }
    function product() {
        let v = unary();
        while (true) {
            if (eat("*")) v *= unary();
            else if (eat("/")) {
                const d = unary();
                if (d === 0) throw new Error("Division par zéro impossible");
                v /= d;
            } else if (/[(√\d]/.test(source[i] || "")) v *= unary(); // 2(3) = 6
            else return v;
        }
    }
    function unary() {
        if (eat("-")) return -unary();
        if (eat("√")) {
            const x = unary();
            if (x < 0) throw new Error("Racine d’un nombre négatif impossible");
            return Math.sqrt(x);
        }
        let v = primary();
        while (true) {
            if (eat("%")) v /= 100;
            else if (eat("²")) v *= v;
            else break;
        }
        return eat("^") ? v ** unary() : v;
    }
    function primary() {
        if (eat("(")) {
            const v = sum();
            if (!eat(")") && i < source.length) throw new Error("Vérifiez les parenthèses");
            return v;
        }
        const m = source.slice(i).match(/^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/);
        if (!m) throw new Error("Expression incomplète");
        i += m[0].length;
        return Number(m[0]);
    }

    const result = sum();
    if (i < source.length) throw new Error("Vérifiez les parenthèses");
    if (!Number.isFinite(result)) throw new Error("Résultat trop grand ou non défini");
    return Number(result.toPrecision(12)); // 0.1 + 0.2 = 0.3
}

function render() {
    const display = $("display");
    display.classList.remove("error");
    display.textContent = pretty(expr) || "0";
    display.scrollLeft = display.scrollWidth;

    // Aperçu du résultat pendant la saisie
    let preview = "";
    if (!done && /[+\-*/^%²√(]/.test(expr)) {
        try { preview = "= " + pretty(String(evaluate(expr))); } catch {}
    }
    $("preview").textContent = preview;
}

function input(v) {
    if (done && /[\d.(√]/.test(v)) expr = "";
    // (-5)² doit donner 25, pas -25
    if (done && expr.startsWith("-") && (v === "²" || v === "^")) expr = `(${expr})`;
    done = false;
    $("expression").textContent = "";

    const number = expr.match(/[\d.]*$/)[0];
    const last = expr.slice(-1);

    if (v === ".") {
        if (number.includes(".")) return;
        if (!number) v = "0.";
    } else if (/\d/.test(v)) {
        if (number === "0") expr = expr.slice(0, -1);
    } else if ("+-*/^".includes(v)) {
        if (!expr && v !== "-") expr = "0";
        else if (v === "-" && "*/^".includes(last)) { /* nombre négatif */ }
        else if (last && "+-*/^".includes(last)) {
            expr = expr.replace(/[+\-*/^]+$/, "");
            if (!expr && v !== "-") expr = "0";
        }
    } else if (v === "%" || v === "²") {
        if (!/[\d.)%²]/.test(last)) return;
    } else if (v === ")") {
        const open = expr.split("(").length - expr.split(")").length;
        if (open <= 0 || !/[\d.)%²]/.test(last)) return;
    }

    expr += v;
    render();
}

function equals() {
    if (!expr || done) return;
    try {
        const result = String(evaluate(expr));
        history = [{ e: expr, r: result }, ...history].slice(0, 20);
        save("history", history);
        $("expression").textContent = pretty(expr) + " =";
        expr = result;
        done = true;
        render();
        renderHistory();
    } catch (error) {
        // L’expression est conservée pour pouvoir la corriger
        $("display").textContent = error.message;
        $("display").classList.add("error");
        $("preview").textContent = "";
    }
}

function clearAll() {
    expr = "";
    done = false;
    $("expression").textContent = "";
    render();
}

function back() {
    if (done) return clearAll();
    expr = expr.slice(0, -1);
    render();
}

function renderHistory() {
    const list = $("list");
    list.innerHTML = history.length ? "" : '<li class="empty">Vos calculs apparaîtront ici.</li>';
    for (const item of history) {
        const li = document.createElement("li");
        const button = document.createElement("button");
        const small = document.createElement("small");
        small.textContent = pretty(item.e);
        button.append(small, pretty(item.r));
        button.onclick = () => {
            // Réutilise le résultat dans le calcul en cours
            if (done || !expr) { expr = ""; done = false; }
            const value = item.r.startsWith("-") ? `(${item.r})` : item.r;
            expr += /[\d.)%²]$/.test(expr) ? "*" + value : value;
            $("expression").textContent = "";
            render();
        };
        li.append(button);
        list.append(li);
    }
}

const actions = { clear: clearAll, back, equals };

$("keys").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    b.dataset.action ? actions[b.dataset.action]() : input(b.dataset.v);
});
// Évite que la souris garde le focus (Entrée doit calculer)
$("keys").addEventListener("mousedown", (e) => e.preventDefault());

document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Enter" && e.target.matches("button:focus-visible")) return;

    const key = { ",": ".", r: "√", Enter: "=", Escape: "clear", Delete: "clear", Backspace: "back" }[e.key] || e.key;
    const selector = key === "=" ? '[data-action="equals"]'
        : actions[key] ? `[data-action="${key}"]`
        : /^[\d.+\-*/^%()√]$/.test(key) ? `[data-v="${key}"]` : null;
    if (!selector) return;

    e.preventDefault();
    const button = document.querySelector(selector);
    button.click();
    button.classList.add("pressed");
    setTimeout(() => button.classList.remove("pressed"), 120);
});

$("copy").onclick = async () => {
    try {
        await navigator.clipboard.writeText($("display").textContent);
        $("copy").textContent = "Copié";
    } catch {
        $("copy").textContent = "Échec";
    }
    setTimeout(() => ($("copy").textContent = "Copier"), 1200);
};

$("theme").onclick = () => {
    const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    save("theme", theme);
};

$("wipe").onclick = () => {
    history = [];
    save("history", history);
    renderHistory();
};

document.documentElement.dataset.theme =
    load("theme", matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
render();
renderHistory();
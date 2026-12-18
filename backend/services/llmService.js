const axios = require("axios");

const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_GROQ_MODEL = "openai/gpt-oss-20b";

const INCOME_CATEGORIES = [
  "Salary",
  "Freelance",
  "Bonus",
  "Passive Income",
  "Investment",
  "Cashback",
  "Gift",
  "Refund",
  "Family",
  "Money Back",
];

const EXPENSE_CATEGORIES = [
  "Rent",
  "Bills",
  "Food",
  "Transport",
  "Entertainment",
  "Shopping",
  "Recharge",
  "Medical",
  "Fitness",
  "Education",
  "EMI",
  "Travel",
  "Personal Care",
  "Subscription",
  "Treat",
  "Lent",
  "Family Support",
  "Investment",
];

const ICON_MAP = {
  Salary: "💰",
  Freelance: "🧑‍💻",
  Bonus: "🎁",
  "Passive Income": "📈",
  Investment: "📊",
  Cashback: "💵",
  Gift: "🎉",
  Refund: "🔄",
  Family: "👨‍👩‍👧‍👦",
  "Money Back": "↩️",
  Rent: "🏠",
  Bills: "🧾",
  Food: "🍔",
  Transport: "🚗",
  Entertainment: "🎬",
  Shopping: "🛍️",
  Recharge: "📱",
  Medical: "💊",
  Fitness: "🏋️",
  Education: "📚",
  EMI: "🏦",
  Travel: "✈️",
  "Personal Care": "🧴",
  Subscription: "📋",
  Treat: "🎂",
  Lent: "🤝",
  "Family Support": "❤️",
};

const CATEGORY_LOOKUP = new Map(
  [...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES].map((cat) => [
    cat.toLowerCase(),
    cat,
  ])
);

class TransactionValidationError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = "TransactionValidationError";
    this.statusCode = statusCode;
  }
}

/**
 * Formats a Date object as YYYY-MM-DD in UTC.
 * @param {Date} date
 * @returns {string}
 */
function toIsoDate(date) {
  return date.toISOString().slice(0, 10);
}

/**
 * Builds the system prompt instructing the LLM to classify and extract transaction fields.
 * @param {string} todayIso
 * @returns {string}
 */
function buildSystemPrompt(todayIso) {
  const yesterday = new Date(`${todayIso}T12:00:00.000Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const yesterdayIso = toIsoDate(yesterday);

  return `You are a financial transaction parser API. Given a user's natural language transaction note, extract structured JSON matching this exact schema:
{
  "type": "income" | "expense",
  "category": "string",
  "amount": number | null,
  "date": "YYYY-MM-DD" | null
}

Rules:
1. Respond ONLY with a valid JSON object. No markdown, no extra text.
2. "type" MUST be either "income" or "expense":
   - Money received, earned, credited, refunded, cashback, gift received, money returned -> "income".
   - Money spent, paid, bought, ordered, lent, recharged, subscribed -> "expense".
   - IMPORTANT: Context overrides merchant names. E.g., "got a cashback on swiggy 50" is "income" (category "Cashback"), NOT Food expense. "yesterday order cancelled and got refund 400" is "income" (category "Refund").
3. "category" MUST be chosen from the most appropriate category below:
   - Income categories: ${INCOME_CATEGORIES.join(", ")}
   - Expense categories: ${EXPENSE_CATEGORIES.join(", ")}
   - Map groceries/vegetables/milk/restaurant/zomato/swiggy food orders to "Food".
   - If nothing fits closely, choose the nearest category from the lists above.
4. "amount":
   - Extract the numeric amount as a JSON number (positive).
   - Convert written-out words and shorthand into numbers: e.g., "five hundred" -> 500, "two thousand five hundred" -> 2500, "1.5k" -> 1500, "1 lakh" -> 100000, "40,000" -> 40000, "Rs. 250.50" -> 250.5.
   - If NO monetary amount is mentioned in the text, you MUST return "amount": null. Never guess or invent an amount.
5. "date":
   - Today's date is ${todayIso}.
   - If a date or relative day is mentioned (e.g., "yesterday", "day before yesterday", "2 days ago", "on 15 Dec"), resolve it to "YYYY-MM-DD" relative to ${todayIso}.
   - If no date is mentioned, return "date": null.

Examples:
- "five hundred spent on grocercy" -> {"type":"expense","category":"Food","amount":500,"date":null}
- "got an cashback on swiggy 120" -> {"type":"income","category":"Cashback","amount":120,"date":null}
- "yesterday order cancelled and got refund" -> {"type":"income","category":"Refund","amount":null,"date":"${yesterdayIso}"}`;
}

/**
 * Normalizes category casing to match known icon_map keys when possible.
 * @param {string} rawCategory
 * @returns {string}
 */
function normalizeCategory(rawCategory) {
  if (typeof rawCategory !== "string") return "";
  const trimmed = rawCategory.trim();
  if (!trimmed) return "";
  return CATEGORY_LOOKUP.get(trimmed.toLowerCase()) || trimmed;
}

/**
 * Validates and normalizes the raw JSON returned by the LLM into the NLP service contract.
 * @param {object} parsed
 * @param {string} rawText
 * @returns {{type: "income"|"expense", category: string, amount: number, icon: string, input: string, date: Date}}
 */
function normalizeParsedTransaction(parsed, rawText) {
  if (!parsed || typeof parsed !== "object") {
    throw new TransactionValidationError(
      "Could not understand the transaction. Please rephrase and include the amount."
    );
  }

  const rawType = typeof parsed.type === "string" ? parsed.type.trim().toLowerCase() : "";
  if (rawType !== "income" && rawType !== "expense") {
    throw new TransactionValidationError(
      "Could not determine whether this transaction is income or expense. Please clarify."
    );
  }

  if (parsed.amount === null || parsed.amount === undefined || parsed.amount === "") {
    throw new TransactionValidationError(
      "Amount is missing. Please mention the transaction amount (e.g., '500 spent on groceries')."
    );
  }

  const numericAmount =
    typeof parsed.amount === "number"
      ? parsed.amount
      : Number(String(parsed.amount).replace(/,/g, "").trim());

  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    throw new TransactionValidationError(
      "Please mention a valid positive amount for the transaction."
    );
  }

  const category = normalizeCategory(parsed.category);
  if (!category) {
    throw new TransactionValidationError(
      "Could not determine a transaction category. Please add a short description."
    );
  }

  let txnDate = new Date();
  if (typeof parsed.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date.trim())) {
    const candidate = new Date(`${parsed.date.trim()}T12:00:00.000Z`);
    if (!Number.isNaN(candidate.getTime())) {
      txnDate = candidate;
    }
  }

  const icon = ICON_MAP[category] || "💸";

  return {
    type: rawType,
    category,
    amount: numericAmount,
    icon,
    input: rawText,
    date: txnDate,
  };
}

/**
 * Calls Groq Chat Completions API to parse a natural-language transaction string.
 * Returns the same core fields as the previous NLP microservice plus resolved date.
 * @param {string} rawText
 * @param {object} [options]
 * @param {Date} [options.now]
 * @param {Function} [options.httpPost]
 * @returns {Promise<{type: "income"|"expense", category: string, amount: number, icon: string, input: string, date: Date}>}
 */
async function parseTransaction(rawText, options = {}) {
  if (typeof rawText !== "string" || !rawText.trim()) {
    throw new TransactionValidationError("Transaction text is required.");
  }

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw new Error("GROQ_API_KEY is not configured on the server.");
  }

  const model = process.env.GROQ_MODEL || DEFAULT_GROQ_MODEL;
  const now = options.now || new Date();
  const todayIso = toIsoDate(now);
  const httpPost = options.httpPost || axios.post;

  const response = await httpPost(
    GROQ_API_URL,
    {
      model,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: buildSystemPrompt(todayIso) },
        { role: "user", content: rawText.trim() },
      ],
    },
    {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      timeout: 30000,
    }
  );

  const content = response?.data?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("Empty response received from Groq LLM.");
  }

  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw new Error("Invalid JSON returned by Groq LLM.");
  }

  return normalizeParsedTransaction(parsed, rawText);
}

module.exports = {
  parseTransaction,
  normalizeParsedTransaction,
  TransactionValidationError,
  ICON_MAP,
  INCOME_CATEGORIES,
  EXPENSE_CATEGORIES,
};

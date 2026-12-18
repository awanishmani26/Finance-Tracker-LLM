const Income = require("../models/Income");
const Expense = require("../models/Expense");
const {
  parseTransaction,
  TransactionValidationError,
} = require("../services/llmService");

exports.processTransaction = async (req, res) => {
  try {
    const { text } = req.body;
    const aiData = await parseTransaction(text);

    const parsedOutput = {
      type: aiData.type,
      category: aiData.category,
      amount: aiData.amount,
      icon: aiData.icon,
      input: aiData.input,
    };

    if (aiData.type === "income") {
      const income = await Income.create({
        userId: req.user._id,
        icon: aiData.icon,
        source: aiData.category,
        amount: aiData.amount,
        date: aiData.date,
      });

      return res.status(201).json({
        success: true,
        transaction: income,
        parsed: parsedOutput,
      });
    }

    const expense = await Expense.create({
      userId: req.user._id,
      icon: aiData.icon,
      category: aiData.category,
      amount: aiData.amount,
      date: aiData.date,
    });

    return res.status(201).json({
      success: true,
      transaction: expense,
      parsed: parsedOutput,
    });
  } catch (error) {
    if (error instanceof TransactionValidationError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }

    console.error("AI transaction failed:", error.response?.data || error.message);

    if (error.response?.status === 429) {
      return res.status(429).json({
        success: false,
        message: "LLM rate limit reached. Please try again in a moment.",
      });
    }

    return res.status(500).json({
      success: false,
      message: "AI transaction failed. Please try again.",
    });
  }
};

"""Async Dual-Memory Router (M3 — deepseekv4.1-flash-1214).

Splits each interaction into episodic chapter-locked `book_memory` vs.
slowly evolving `user_memory` (style/taste only, confidence >= 0.80 write-guard).
"""

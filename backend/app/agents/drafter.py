"""3-Agent Drafting & Comment-Revision Team (M4 — glm5.3 + deepseekv4.1-flash-1214).

Rule 3 (Zero Pretraining Bleed): receives ONLY staged `book_memory` rows where
include_in_review = TRUE (excluding Q&A if drop_followup_qa = TRUE).
`user_memory` (category='writing_voice') is tone/style guidance ONLY.
"""

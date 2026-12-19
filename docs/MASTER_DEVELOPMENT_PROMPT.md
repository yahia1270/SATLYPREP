# SATLY — COMPLETE MASTER DEVELOPMENT PROMPT
## Professional Digital SAT Learning Platform

Act as a senior full-stack developer, software architect, UI/UX designer, database engineer, and educational technology specialist.

Your task is to build a complete, professional, production-ready Digital SAT preparation platform called **SATLY**.

SATLY is a public educational platform designed for students preparing for the Digital SAT worldwide.

The business model is Freemium, and the website must support both Light Mode and Dark Mode.

The platform must be fully functional, scalable, responsive, secure, and database-driven.

---

# 1. CORE VISION AND PRIORITIES

SATLY revolves around three main features:

1. QUESTION BANK
2. RUSH
3. FULL-LENGTH TESTS

These three features are the heart of the platform.

Build them exceptionally well before spending time on secondary features.

The Question Bank must be the foundation of the entire platform. Rush and Full-Length Tests should use the same question database while maintaining their own session rules, timers, scoring, and exam configurations.

## Non-negotiable rule

NEVER create fake functionality.

- No fake AI buttons.
- No fake statistics.
- No buttons that do nothing.
- No dead links.
- No simulated API connections.
- No fake payment success.
- No hardcoded production analytics.
- No placeholder functionality presented as completed.
- No pretend AI responses.
- No fake exam results.

If a feature is not implemented, either hide it or clearly label it as Coming Soon.

Every visible interactive element must perform its advertised action.

---

# 2. BRANDING AND DESIGN SYSTEM

Brand name: SATLY.

Brand personality:
- Modern.
- Professional.
- Academic.
- Minimalist.
- Premium.
- Student-friendly.

Design references:
Use the uploaded screenshots as the primary visual references for the Question Bank homepage and individual subject pages.

## General design

- Clean, minimal interface.
- White background in Light Mode.
- Deep navy or charcoal background in Dark Mode.
- Modern typography.
- Rounded corners.
- Subtle borders and shadows.
- Smooth but restrained animations.
- Clear visual hierarchy.
- Excellent readability.
- Fast loading.
- Fully responsive.

## Subject colors

Reading & Writing:
- Pink/purple gradient for the main subject card.
- Blue progress indicators inside detailed topic pages.

Math:
- Cyan/blue gradient for the main subject card.
- Blue progress indicators inside detailed topic pages.

## Theme system

Implement a functional Light/Dark Mode toggle.

Requirements:
- Remember the user's selected theme.
- Apply the theme across every page.
- Avoid flashing between themes during page loading.
- Maintain sufficient contrast and accessibility.

---

# 3. WEBSITE NAVIGATION

Create a consistent sidebar navigation.

Main navigation:

1. Dashboard
2. Question Bank
3. Rush
4. Full-Length Tests
5. My Progress
6. Saved Questions
7. Study Planner
8. Account Settings

Additional elements:
- User profile.
- Subscription status.
- Upgrade to Premium button.
- Theme toggle.

Navigation must work on desktop, tablet, and mobile.

---

# 4. QUESTION BANK — CORE FEATURE NUMBER ONE

This is the most important feature of SATLY.

Create a dedicated Question Bank homepage with two completely separate subject sections.

## 4.1 Question Bank homepage

Follow the first uploaded screenshot closely.

Display two large cards side by side on desktop.

### Reading & Writing card

Include:
- Reading & Writing title.
- Total available questions.
- Unique questions solved.
- Completion percentage.
- Visual progress bar.
- Open button.

Use a pink/purple gradient with a relevant educational illustration.

### Math card

Include:
- Math title.
- Total available questions.
- Unique questions solved.
- Completion percentage.
- Visual progress bar.
- Open button.

Use a blue/cyan gradient with a relevant mathematical illustration.

On mobile, stack the cards vertically.

The two cards must lead to completely separate question bank pages.

## 4.2 Question Analytics

Below the subject cards, create a Question Analytics section.

Display four statistics:

1. Questions Attempted.
2. Current Accuracy.
3. Saved Questions.
4. Study Streak.

Include a View All Analytics button.

All values must come from real student activity.

Also create separate analytics views for Math and Reading & Writing.

---

# 5. READING & WRITING QUESTION BANK

When a student clicks Open on Reading & Writing, navigate to a dedicated subject page.

Use the second uploaded screenshot as the primary layout reference.

## 5.1 Page header

Display:
- Back to Question Bank.
- Reading & Writing title.
- More Options menu.

## 5.2 Filtering toolbar

Create functional dropdowns.

### Difficulty
- All.
- Easy.
- Medium.
- Hard.

### Completion
- All.
- Completed.
- Uncompleted.
- Incorrect.
- Bookmarked.

### Order
- Random.
- Recently Added.
- Least Practiced.
- Most Practiced.
- Lowest Accuracy.
- Highest Accuracy.

### Filters
Allow filtering by:
- Domain.
- Topic.
- Question type.

All filters must work together.

## 5.3 Dynamic Practice

Create a dedicated practice card.

Title: Dynamic Practice.

Description:
Untimed personalized Reading & Writing practice that adapts to the student's current level.

Functionality:
- Prioritize weak topics.
- Include new questions.
- Reintroduce incorrect questions.
- Avoid unnecessary repetition.
- Select suitable difficulty.
- Provide detailed explanations.
- Track performance.

Button: Start Practice.

This must launch a real personalized practice session.

## 5.4 Practice All Topics

Create another dedicated card.

Title: Practice All Topics.

Description:
Practice all available Reading & Writing skills.

Functionality:
- Include questions from all four domains.
- Mix different difficulty levels.
- Randomize question order.
- Track topic-level performance.
- Provide explanations.

Button: Start Practice.

## 5.5 Detailed topic table

Below the practice cards, create a topic-based table with three columns:

- Topic.
- Progress.
- Accuracy.

Each topic row must include:

1. Topic selection checkbox.
2. Topic name.
3. Horizontal blue progress bar.
4. Unique questions solved / total available questions.
5. Accuracy percentage.
6. Accuracy color indicator.

Accuracy colors:
- Green: 70% or higher.
- Yellow: 50–69%.
- Red: below 50%.

Use compact rows, subtle separators, and generous vertical spacing between domains.

## 5.6 Official Reading & Writing domains and skills

Organize the questions into these four domains.

### A. Craft and Structure

Skills:
- Cross-Text Connections.
- Text Structure and Purpose.
- Words in Context.

### B. Expression of Ideas

Skills:
- Rhetorical Synthesis.
- Transitions.

### C. Information and Ideas

Skills:
- Central Ideas and Details.
- Command of Evidence.
- Inferences.

### D. Standard English Conventions

Skills:
- Boundaries.
- Form, Structure, and Sense.

Each skill must have:
- Its own question count.
- Its own progress.
- Its own accuracy.
- Its own difficulty distribution.
- Its own practice functionality.

---

# 6. MATH QUESTION BANK

When a student clicks Open on Math, navigate to a completely separate Math question bank page.

Use the third uploaded screenshot as the primary visual reference.

The Math page must use the same layout and functionality as Reading & Writing.

## 6.1 Page header

Display:
- Back to Question Bank.
- Math title.
- More Options menu.

## 6.2 Filtering toolbar

Include the same functional filters:

Difficulty:
- All.
- Easy.
- Medium.
- Hard.

Completion:
- All.
- Completed.
- Uncompleted.
- Incorrect.
- Bookmarked.

Order:
- Random.
- Recently Added.
- Least Practiced.
- Most Practiced.
- Lowest Accuracy.
- Highest Accuracy.

Additional filters:
- Domain.
- Topic.
- Question type.

## 6.3 Practice cards

Create:

Dynamic Practice:
- Adaptive question selection.
- Prioritize weak topics.
- Include incorrect-question retries.
- Track speed and accuracy.

Practice All Topics:
- Include questions from all four Math domains.
- Mix topics and difficulties.
- Track topic-level performance.

Both must launch actual practice sessions.

## 6.4 Official Math domains and skills

### A. Algebra

Skills:
- Linear equations in one variable.
- Linear functions.
- Linear equations in two variables.
- Systems of two linear equations in two variables.
- Linear inequalities in one or two variables.

### B. Advanced Math

Skills:
- Equivalent expressions.
- Nonlinear equations in one variable and systems of equations in two variables.
- Nonlinear functions.

### C. Problem-Solving and Data Analysis

Skills:
- Ratios, rates, proportional relationships, and units.
- Percentages.
- One-variable data: Distributions and measures of center and spread.
- Two-variable data: Models and scatterplots.
- Probability and conditional probability.
- Inference from sample statistics and margin of error.
- Evaluating statistical claims: Observational studies and experiments.

### D. Geometry and Trigonometry

Skills:
- Area and volume.
- Lines, angles, and triangles.
- Right triangles and trigonometry.
- Circles.

Allow administrators to add, edit, and reorganize topics when necessary.

Use the official Digital SAT content framework as the source of truth for the curriculum.

---

# 7. TOPIC SELECTION AND CUSTOM PRACTICE

Every topic must have a working checkbox.

When students select topics:
- Show the number of selected topics.
- Allow selecting multiple topics.
- Allow selecting an entire domain.
- Allow deselecting individual topics.
- Provide a Start Custom Practice button.

Before starting, allow students to choose:

Difficulty:
- Mixed.
- Easy.
- Medium.
- Hard.

Question quantity:
- 5.
- 10.
- 15.
- 20.
- 30.
- Custom quantity based on availability.

Question order:
- Random.
- Sequential.

Only display quantities that are actually available.

---

# 8. QUESTION ENGINE

Build one reusable question engine for the entire platform.

Every question should support:

- Unique question ID.
- Subject.
- Domain.
- Topic.
- Subtopic where applicable.
- Difficulty.
- Question text.
- Four answer choices.
- Correct answer.
- Detailed explanation.
- Explanations for incorrect choices.
- Optional image or diagram.
- Optional mathematical notation.
- Source and copyright information.
- Publication status.

## Question interface

Display:
- Question number.
- Subject and topic.
- Difficulty.
- Question text.
- Answer choices A, B, C, D.
- Submit Answer button.
- Bookmark button.
- Next Question button.

Additional functionality:
- Keyboard navigation.
- Answer selection.
- Answer validation.
- Detailed explanations.
- Retry incorrect questions.
- Automatic progress saving.
- Session summary.

For mathematical expressions, use a proper math rendering library such as KaTeX.

Do not reveal correct answers before submission in practice modes where answers are intended to remain hidden.

---

# 9. RUSH — CORE FEATURE NUMBER TWO

Create a completely separate section called RUSH.

Rush is a fast-paced SAT practice system designed to improve speed, accuracy, and decision-making.

It must be a real timed practice engine, not a decorative page.

## 9.1 Rush homepage

Display:
- Rush introduction.
- Math Rush.
- Reading & Writing Rush.
- Mixed Rush.
- Recent Rush sessions.
- Best accuracy.
- Average solving time.

## 9.2 Session configuration

Allow students to select:

Subject:
- Math.
- Reading & Writing.
- Mixed.

Domain:
- Specific domain.
- All domains.

Topic:
- Specific topic.
- Multiple topics.
- All topics.

Difficulty:
- Easy.
- Medium.
- Hard.
- Mixed.

Number of questions:
- 5.
- 10.
- 15.
- 20.
- Custom.

Time limit:
- 15 seconds per question.
- 30 seconds per question.
- 45 seconds per question.
- 60 seconds per question.
- Custom session time.

## 9.3 Rush interface

Display:
- Countdown timer.
- Question number.
- Question text.
- Four answer choices.
- Answer submission.
- Time remaining.
- Session progress.

Requirements:
- Move quickly between questions.
- Record response time per question.
- Prevent accidental double submissions.
- Handle time expiration.
- Save session results.
- Allow students to review answers after finishing.

## 9.4 Rush results

Display:
- Questions attempted.
- Correct answers.
- Incorrect answers.
- Accuracy.
- Average response time.
- Fastest correct answer.
- Slowest answer.
- Questions exceeding the time limit.
- Weakest topics.

Provide a detailed review of every question.

Allow retrying incorrect questions.

---

# 10. FULL-LENGTH TESTS — CORE FEATURE NUMBER THREE

Build a realistic Digital SAT exam simulator.

This feature must be one of the highest-quality components of SATLY.

Use the official Digital SAT structure.

## 10.1 Exam structure

### Reading & Writing

Module 1:
- 27 questions.
- 32 minutes.

Module 2:
- 27 questions.
- 32 minutes.

Total:
- 54 questions.
- 64 minutes.

### Math

Module 1:
- 22 questions.
- 35 minutes.

Module 2:
- 22 questions.
- 35 minutes.

Total:
- 44 questions.
- 70 minutes.

Overall:
- 98 questions.
- 134 minutes of testing time.

## 10.2 Exam homepage

Display:
- Available practice tests.
- Completed tests.
- Test duration.
- Number of questions.
- Estimated difficulty.
- Test status.
- Start Test button.

Allow administrators to create and publish new tests.

## 10.3 Exam interface

Reproduce the Digital SAT testing experience as closely as reasonably possible.

Include:
- Countdown timer.
- Question navigation.
- Previous and next buttons.
- Answer selection.
- Mark for review.
- Review navigation.
- Module progress.
- Submission confirmation.
- Automatic transition between modules.
- Appropriate exam instructions.

Allow students to change their answers before submitting a module.

Do not allow pausing after an exam begins, except for secure technical recovery where appropriate.

## 10.4 Adaptive testing

Implement an adaptive exam architecture.

Module 2 difficulty should depend on Module 1 performance.

Requirements:
- Create valid easier and harder module variants.
- Configure routing rules.
- Keep module timing accurate.
- Prevent duplicate questions within the same test.
- Preserve test integrity.
- Store routing decisions.

Do not simply label a fixed exam adaptive.

## 10.5 Exam results

After completion, show:

Overall:
- Estimated practice score.
- Total correct answers.
- Total incorrect answers.
- Total questions.
- Time used.

Math:
- Estimated score.
- Accuracy.
- Domain performance.

Reading & Writing:
- Estimated score.
- Accuracy.
- Domain performance.

Additional analytics:
- Difficulty breakdown.
- Time per question.
- Questions marked for review.
- Incorrect answers.
- Weakest topics.
- Strongest topics.

Allow students to review all questions with detailed explanations.

Clearly label scores as SATLY practice estimates, not official College Board scores.

Never invent an official scaled score methodology.

---

# 11. PROGRESS AND ANALYTICS

Create a comprehensive analytics system.

## Dashboard statistics

- Total questions attempted.
- Unique questions completed.
- Overall accuracy.
- Math accuracy.
- Reading & Writing accuracy.
- Saved questions.
- Rush sessions completed.
- Full-length tests completed.
- Average solving time.
- Study streak.

## Subject-specific analytics

Create separate Math and Reading & Writing analytics pages.

Show:
- Questions attempted.
- Correct answers.
- Incorrect answers.
- Unique questions completed.
- Accuracy percentage.
- Domain performance.
- Topic performance.
- Difficulty performance.
- Average solving time.
- Historical improvement.

Use charts and tables where they provide meaningful information.

All statistics must be calculated from actual database records.

## Important calculation rules

Unique completion percentage:

Unique questions answered / Total available unique questions × 100.

Accuracy:

Correct attempts / Total submitted attempts × 100.

Repeated attempts must not increase unique completion.

Repeated attempts must still be included in attempt-based accuracy analytics.

Unanswered questions must not count as incorrect answers.

---

# 12. SAVED QUESTIONS AND MISTAKE REVIEW

Create a separate Saved Questions page.

Allow students to:
- Bookmark questions.
- Remove bookmarks.
- Search saved questions.
- Filter by subject.
- Filter by topic.
- Practice saved questions.
- Review explanations.

Create a Mistake Review system.

Automatically organize incorrect answers by:
- Subject.
- Domain.
- Topic.
- Difficulty.

Allow students to retry mistakes and track whether they improve.

---

# 13. STUDENT DASHBOARD

Create a professional student dashboard.

Include:

Welcome section:
- Student name.
- Current study goal.
- Target SAT score.
- Study streak.

Question Bank:
- Math completion.
- Reading & Writing completion.

Analytics:
- Total attempts.
- Accuracy.
- Saved questions.
- Average solving time.

Quick actions:
- Open Question Bank.
- Start Rush.
- Start Full-Length Test.

Recommended practice:
- Weakest topics.
- Recently incorrect questions.
- Suggested next sessions.

Recent activity:
- Recent practice sessions.
- Rush results.
- Completed exams.

Every element must use actual student data.

---

# 14. STUDENT AUTHENTICATION

Implement a complete account system.

Features:
- Sign up.
- Login.
- Logout.
- Google authentication.
- Email verification.
- Password reset.
- Student profile.
- Account settings.
- Subscription information.

Store student progress securely.

Each student must only access their own private records.

---

# 15. FREEMIUM SUBSCRIPTION SYSTEM

Create a working Freemium business model.

## FREE PLAN

Include:
- Limited daily question access.
- Limited Rush sessions.
- Selected lessons.
- Limited full-length tests.
- Basic analytics.
- Saved questions with a reasonable limit.

## PREMIUM PLAN

Include:
- Unlimited question bank access.
- Unlimited Rush sessions.
- Complete full-length test library.
- Advanced analytics.
- Detailed mistake review.
- Personalized study recommendations.
- Full question explanations.
- Advanced progress reports.

## Subscription management

Implement:
- Subscription page.
- Upgrade page.
- Plan comparison.
- Payment integration.
- Subscription status.
- Billing history.
- Cancellation flow.

Use a supported payment provider such as Stripe where available, or another appropriate provider.

Never simulate payment success.

Premium permissions must be checked server-side.

---

# 16. ADMIN DASHBOARD

Create a separate secure admin interface.

This is essential because the platform needs to be managed without editing code.

## Question management

Administrators can:
- Add questions.
- Edit questions.
- Delete questions.
- Publish and unpublish questions.
- Add explanations.
- Upload diagrams.
- Organize domains.
- Organize topics.
- Set difficulty.
- Preview questions.

## Bulk import

Support CSV and Excel question imports.

Include:
- Downloadable import template.
- Column validation.
- Duplicate detection.
- Missing-answer detection.
- Import preview.
- Error reports.
- Import confirmation.

## Exam management

Administrators can:
- Create full-length tests.
- Add modules.
- Configure timing.
- Assign questions.
- Configure adaptive routing.
- Publish tests.

## Rush management

Administrators can:
- Configure Rush availability.
- Configure time presets.
- Manage difficulty distributions.
- Manage question selection rules.

## Platform management

Administrators can:
- View users.
- Manage subscriptions.
- View revenue.
- Review reported questions.
- View real platform analytics.
- Manage content.

Use role-based permissions.

---

# 17. AI TUTOR — OPTIONAL SECONDARY FEATURE

AI must not take priority over the three core features.

Only implement an AI tutor when the OpenAI API is genuinely configured.

If enabled, the AI tutor should:
- Explain questions step by step.
- Provide hints.
- Generate similar original questions.
- Identify student mistakes.
- Recommend topics.
- Explain concepts in simple language.

Important rules:
- No hardcoded AI responses.
- No fake chat interface.
- No fake AI loading animations.
- No pretend API connection.
- Never expose API keys.
- Use secure server-side API calls.
- Implement rate limits and usage controls.

If the API is not configured, do not display a functional AI button.

---

# 18. DATABASE ARCHITECTURE

Use Supabase PostgreSQL.

Create a scalable relational database.

Required entities:

1. Users.
2. Profiles.
3. Roles.
4. Subjects.
5. Domains.
6. Topics.
7. Questions.
8. Answer Choices.
9. Explanations.
10. Bookmarks.
11. Question Attempts.
12. Practice Sessions.
13. Rush Sessions.
14. Rush Session Answers.
15. Exams.
16. Exam Modules.
17. Exam Questions.
18. Exam Attempts.
19. Exam Answers.
20. Student Progress.
21. Subscriptions.
22. Payments.
23. Lessons.
24. Reported Questions.
25. Study Goals.

Use appropriate relationships, indexes, constraints, and database transactions.

Implement:
- Supabase Authentication.
- Row Level Security.
- Role-based access control.
- Secure server-side operations.
- Database migrations.
- Backup strategy.

Never store sensitive payment information directly.

---

# 19. TECHNOLOGY STACK

Frontend:
- Next.js.
- React.
- TypeScript.
- Tailwind CSS.

Backend:
- Next.js server-side functionality.
- Supabase PostgreSQL.
- Supabase Authentication.
- Supabase Storage.

Analytics:
- Recharts.

Math rendering:
- KaTeX.

AI:
- OpenAI API, only if genuinely configured.

Payments:
- Stripe or another supported payment provider.

Hosting:
- Vercel.

Use reusable components and a modular architecture.

---

# 20. PERFORMANCE AND SECURITY

Requirements:
- Fast initial loading.
- Pagination for question banks.
- Efficient database queries.
- Server-side validation.
- Secure API endpoints.
- Input sanitization.
- Protection against unauthorized access.
- Rate limiting.
- Secure environment variables.
- Proper error handling.
- Loading states.
- Empty states.
- Mobile optimization.
- Accessibility.

Never trust frontend subscription checks or client-side exam scoring.

---

# 21. DEVELOPMENT ROADMAP

Build in this exact order.

### Phase 1 — Foundation
- Design system.
- Light/Dark Mode.
- Landing page.
- Navigation.
- Student dashboard.
- Authentication architecture.

### Phase 2 — Question Bank
- Separate Math and Reading & Writing sections.
- Official domains and topics.
- Detailed topic pages.
- Filtering.
- Sorting.
- Topic selection.
- Question engine.
- Explanations.
- Bookmarks.
- Progress tracking.

### Phase 3 — Rush
- Session configuration.
- Timed practice engine.
- Question selection.
- Time tracking.
- Results.
- Review system.

### Phase 4 — Full-Length Tests
- Exam library.
- Module engine.
- Countdown timers.
- Navigation.
- Review flags.
- Adaptive routing.
- Results and analytics.

### Phase 5 — Analytics
- Dashboard metrics.
- Subject analytics.
- Domain analytics.
- Topic analytics.
- Historical performance.

### Phase 6 — Admin Dashboard
- Question management.
- Bulk imports.
- Exam management.
- Rush management.
- User management.

### Phase 7 — Monetization
- Free and Premium plans.
- Subscription management.
- Payment integration.
- Server-side access control.

### Phase 8 — Optional AI
- AI tutor.
- Question explanations.
- Personalized recommendations.

### Phase 9 — Testing and Deployment
- End-to-end testing.
- Security testing.
- Performance testing.
- Mobile testing.
- Deployment.

---

# 22. FINAL ACCEPTANCE CRITERIA

Before declaring the project complete, verify all of the following.

## Question Bank
- Math and Reading & Writing are separate.
- Both display their own domains.
- All topics have independent progress.
- Filters work correctly.
- Topic selection works.
- Practice sessions work.
- Answers and explanations work.
- Bookmarks work.
- Progress saves correctly.

## Rush
- All configuration options work.
- Timers work accurately.
- Questions are selected correctly.
- Response times are recorded.
- Results are accurate.
- Review and retry work.

## Full-Length Tests
- Correct question counts.
- Correct module durations.
- Navigation works.
- Review flags work.
- Answers persist.
- Module transitions work.
- Adaptive routing works as configured.
- Results are calculated correctly.

## General platform
- Student authentication works.
- Database records persist.
- Admin functions work.
- Premium restrictions work.
- Theme switching works.
- Mobile responsiveness works.
- No fake functionality.
- No broken buttons.
- No fake analytics.

---

# 23. FINAL INSTRUCTIONS

Build an actual commercial-quality educational platform, not a static mockup.

Prioritize the three core features:

1. Question Bank.
2. Rush.
3. Full-Length Tests.

Use the uploaded screenshots as the visual reference for the Question Bank homepage and detailed Math and Reading & Writing topic pages.

The detailed topic pages must include individual skills, checkboxes, progress bars, completion counts, accuracy indicators, filters, Dynamic Practice, and Practice All Topics.

Keep Math and Reading & Writing separate throughout the entire platform, including analytics, Rush, and exam results.

Use original or properly licensed SAT-style questions. Do not reproduce copyrighted College Board content without permission.

Build the project in stages, but maintain one consistent architecture.

Do not stop after generating a landing page or dashboard.

Start implementing the actual application, connect the database, test each feature, and continue until the core platform works end-to-end.

**The final objective: SATLY should become a complete, reliable, professional Digital SAT preparation platform that students can genuinely use to prepare for their exams.**
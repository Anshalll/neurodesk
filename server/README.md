# Billing setup

AI usage and payment records are stored in the `ai_usage` and `payments` tables.
Completed-note learning activity is stored in the `study_streaks` table.
The backend's existing `db.create_all()` startup step creates these tables; the
database user therefore needs permission to create tables during deployment.

Set these environment variables on the Lambda function before enabling checkout:

- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`

Use Razorpay test credentials while testing and live credentials for production.
Keep the secret in Lambda environment configuration or a secrets manager; do not
commit either value. The frontend receives only the public key ID from the
authenticated order endpoint. Payments are credited only after the backend
validates the Razorpay signature and confirms the captured payment with Razorpay.

The available one-time INR plans (in rupees) are defined in
`controllers/payment_controller.py`: 1,000 questions for INR 100, 2,000 for
INR 300, and 5,000 for INR 500. New accounts receive 30 free questions. A
successful AI response uses one question; purchased questions add to the
remaining balance and do not expire.

Deploy the backend and the frontend after changing the implementation. The
frontend loads Razorpay Checkout from Razorpay's hosted script.

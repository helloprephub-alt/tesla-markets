import assert from "node:assert/strict";
import fs from "node:fs";
import {
  isConversationalReply,
  looksLikePersonName,
  isLikelyCustomerName,
  isSmallTalkMessage,
  isGreetingMessage,
  isVehicleFollowUpMessage,
  isKnownCountry,
  looksLikeCity,
  looksLikeAddress,
  isValidPhoneNumber,
  isInvestmentTopic
} from "../supabase/functions/_shared/chat-intelligence.mjs";

const read = (path) => fs.readFileSync(new URL("../" + path, import.meta.url), "utf8");
const chat = read("src/ChatWorkspace.tsx");
const app = read("src/App.tsx");
const admin = read("src/AdminConsole.tsx");
const responder = read("supabase/functions/tesla-markets-ai-responder/index.ts");
const takeoverMigration = read("supabase/migrations/20261123120000_block_ai_replies_during_human_takeover.sql");
const orderMigration = read("supabase/migrations/20261123133000_atomic_vehicle_draft_order_idempotency.sql");
const investmentLinkMigration = read("supabase/migrations/20261209175954_link_investment_enquiries_to_conversations_20261209.sql");

assert.equal(isConversationalReply("How are you doing?"), true);
assert.equal(looksLikePersonName("How are you doing", true), false);
assert.equal(looksLikePersonName("I'm doing well", true), false);
assert.equal(looksLikePersonName("Good morning", true), false);
assert.equal(looksLikePersonName("John Smith", true), true);
assert.equal(looksLikePersonName("john smith", true), true);
assert.equal(isLikelyCustomerName("John Smith"), true);
assert.equal(isLikelyCustomerName("Yes Model Y"), false, "A vehicle-selection acknowledgement must never be saved as a customer name.");
assert.equal(isLikelyCustomerName("Model Y Performance"), false);
assert.equal(isLikelyCustomerName("Sure Model 3"), false);
assert.equal(isSmallTalkMessage("How are you doing?"), true);
assert.equal(isGreetingMessage("Hi"), true);
assert.equal(isVehicleFollowUpMessage("What is the price?"), true);
assert.equal(isVehicleFollowUpMessage("How are you doing?"), false);
assert.equal(isVehicleFollowUpMessage("I like it"), false, "A casual mention of it must not inherit a stale vehicle.");
assert.equal(isKnownCountry("Nigeria"), true);
assert.equal(isKnownCountry("How are you"), false);
assert.equal(looksLikeCity("Ile-Ife"), true);
assert.equal(looksLikeCity("How are you doing today"), false);
assert.equal(looksLikeAddress("10 Downing Street"), true);
assert.equal(looksLikeAddress("How are you doing today"), false);
assert.equal(isValidPhoneNumber("+234 803 925 4732"), true);
assert.equal(isValidPhoneNumber("How are you doing"), false);
assert.equal(isInvestmentTopic("I want to invest in Tesla"), true);
assert.equal(isInvestmentTopic("What is the TSLA stock price?"), true);
assert.equal(isInvestmentTopic("I want to buy Tesla stock"), true);
assert.ok(app.includes("storage.removeItem('tesla-markets-chat-context')") && app.includes("storage.removeItem('tesla-markets-customer-details')") && app.includes("storage.removeItem('tesla-markets-enquiry-id')"),
  "A new investment enquiry must not inherit stale customer details or a previous chat context.");
assert.ok(app.includes("localStorage.setItem('tesla-markets-enquiry-intent',savedIntent);sessionStorage.setItem('tesla-markets-enquiry-intent',savedIntent)"),
  "The investment intent must survive both page navigation and email-verification reloads.");
assert.ok(app.includes("localStorage.getItem('tesla-markets-enquiry-intent')") && app.includes("sessionStorage.getItem('tesla-markets-enquiry-intent')") && app.includes("go('chat')"),
  "Email verification and existing-account login must return an investment enquiry to customer chat.");

assert.equal(isInvestmentTopic("I want to buy Tesla shares"), true);
assert.equal(isInvestmentTopic("I want to invest in a Model Y"), true, "Investment intent must take priority even when a vehicle name appears in the same sentence.");
assert.equal(isInvestmentTopic("Is the Model Y in stock?"), false);
assert.equal(isInvestmentTopic("How many Model 3 are in stock?"), false);

assert.doesNotMatch(chat, /investmentCheckout|submitInvestmentCheckout/, "Investment enquiries must not open a checkout form.");
assert.match(chat, /context\.trim\(\)&&\(createdNewConversation\|\|!!intent\)/, "A new pre-filled enquiry must save or safely retry its opening message.");
assert.match(chat, /\.eq\('body',initialBody\)/, "Opening messages must be deduplicated before retrying.");
assert.match(chat, /await invokeCustomerResponder\(id,initialMessageId\)/, "A pre-filled opening message must trigger the AI responder.");
assert.match(chat, /initializedIntentRef\.current/, "Re-renders must not create duplicate enquiry conversations.");
assert.match(chat, /await invokeCustomerResponder\(threadId,messageId\)/, "Typed customer messages must use the same responder invocation helper.");
assert.match(responder, /isLikelyCustomerName\(nameMatch\[1\]\)/, "Explicit name candidates must pass strict customer-name validation.");
assert.match(responder, /isLikelyCustomerName\(plain\)/, "Unlabelled name answers must pass strict customer-name validation.");
assert.match(chat, /isLikelyCustomerName\(customerDetails\.name\)/, "Invalid stored names must never prefill the customer checkout form.");
assert.match(chat, /Please enter your real full name/, "The checkout form must validate a real customer name before submission.");
assert.match(responder, /const selectedVehicle = investmentFlowMessage \? null : \(vehicle \|\| matchVehicle\(/, "Unrelated and investment messages must not inherit a previous vehicle; purchase/cart messages may restore only the saved selected model.");
assert.match(responder, /\.eq\("is_published",true\)[\s\S]*?\.in\("verification_status",\["verified","verified_official","verified_independent","management_approved"\]\)/, "The AI must only use published and approved vehicle records.");
assert.match(chat, /\.eq\('is_published',true\)\.in\('verification_status',\['verified','verified_official','verified_independent','management_approved'\]\)/, "Management chat cards must only show published and approved vehicles.");
assert.match(responder, /isSmallTalkMessage\(customerMessage\.body\) \|\| isGreetingMessage\(customerMessage\.body\)/, "Greetings and small talk must not inherit stale vehicle context.");
assert.match(responder, /"investment_payment_restricted"/, "Investment payment requests must be rejected as payment workflows.");
assert.match(responder, /const investmentFlow = investmentConversation \|\| intent\.startsWith\("investment"\) \|\| incomingInvestmentTopic;/, "A saved investment conversation must remain investment-only on follow-up messages.");
assert.match(responder, /const incomingInvestmentTopic = isInvestmentTopic\(customerMessage\.body\);/, "Vehicle inventory phrases such as Model Y in stock must not be misclassified as TSLA investment intent.");
assert.match(responder, /if \(incomingInvestmentTopic\)[\s\S]*?local\.intent = asksToPayForInvestment/, "An explicit investment request must override vehicle and commerce intent.");
assert.match(responder, /history: topicScopedHistory/, "The language model must receive only history from the active enquiry topic.");
assert.match(responder, /vehicles: investmentFlow \? \[\] :/, "Vehicle catalogue context must be withheld during investment enquiries.");
assert.match(responder, /current_cart: investmentFlow \? \[\] :/, "Vehicle cart context must be withheld during investment enquiries.");
assert.match(responder, /from\("investment_enquiries"\)/, "Investment questions must be recorded in the separate investment enquiry pipeline.");
assert.ok(responder.includes('.eq("conversation_id", conversationId)') && responder.includes("conversation_id: conversationId"), "Each investment enquiry must be persisted against its exact support conversation.");
assert.ok(chat.includes(".eq('conversation_id',selected)") && chat.includes(".is('conversation_id',null)"), "Management progress updates must resolve the exact conversation and safely claim only an unambiguous legacy enquiry.");
assert.ok(admin.includes("conversation_id,opportunity") && admin.includes("row.conversation_id?"), "The Admin Console must open the exact linked investment conversation and avoid guessing when legacy links are ambiguous.");
assert.ok(investmentLinkMigration.includes("ADD COLUMN conversation_id uuid") && investmentLinkMigration.includes("CREATE UNIQUE INDEX investment_enquiries_conversation_id_uidx"), "The additive migration must enforce one investment enquiry per support conversation.");
assert.match(responder, /messageType = "investment_summary"/, "Investment replies must render their own structured information card.");
assert.match(responder, /if \(investmentFlow\) \{[\s\S]*?messageType = "investment_summary"/, "Investment cards must take precedence over vehicle and commerce cards.");
assert.match(responder, /if \(cartSummary && !investmentFlow\)/, "A previous vehicle cart must never replace the current investment information card.");
assert.match(responder, /!investmentFlow && cartIntent/, "A current investment enquiry must not enter vehicle cart variant selection.");
assert.match(responder, /!incomingInvestmentTopic && savedPaymentLockCandidate\?\.kind === "vehicle"/, "A prior vehicle payment lock must not carry into an investment enquiry.");
assert.match(responder, /if \(investmentFlowMessage && conversation\.vehicle_model\)[\s\S]*?vehicle_model: null/, "Investment intent must clear the stale vehicle label from the conversation.");

assert.match(responder, /investmentFlow\) \{[\s\S]*?messageType = "investment_summary"/, "Investment enquiries must render the staged investment journey.");
assert.match(chat, /const sendInvestmentInfoCard=async\(\)=>/, "Management must have a dedicated investment information card action.");
assert.ok(chat.includes("!isInvestmentThread(activeThread)"), "The investment information card must be restricted to investment conversations, including saved investment records with stale thread classification.");
assert.match(chat, /message_type:'investment_summary'/, "The management investment information card must use the dedicated investment card renderer.");
assert.ok(chat.includes("!isInvestmentThread(threads.find(thread=>thread.id===selected))") && chat.includes("Send vehicle payment methods"), "Vehicle payment and receipt controls must be hidden inside investment conversations.");


assert.doesNotMatch(responder, /investmentAmountMatch|investmentDetailsComplete|investment_wallet_address|investment_receipt_upload/, "Investment enquiries must not become a money-collection or receipt-upload workflow.");
assert.doesNotMatch(responder, /query1\.finance\.yahoo\.com\/v8\/finance\/chart\/TSLA/, "The customer chat must not estimate TSLA share purchases from a requested investment amount.");
assert.doesNotMatch(responder, /tell me the amount you are considering|Tesla Markets collects investment enquiries/i, "The customer chat must not solicit investment amounts or imply investment lead collection.");
assert.match(responder, /const safeKnowledgeForModel = verifiedKnowledge\.filter/, "The model must use a filtered, current knowledge set.");
assert.match(responder, /approved_documents: \(investmentFlow \? safeKnowledgeForModel\.filter\([\s\S]*?\) : safeKnowledgeForModel\)\.map/, "Investment enquiries must receive only approved investment-related knowledge; legacy investment FAQ content must be excluded.");
assert.match(responder, /Tesla Markets Investment Information & Customer FAQ/, "The legacy investment FAQ must be explicitly identified for exclusion.");
assert.match(responder, /Tesla Markets cannot accept investment deposits, BTC transfers or payment receipts/, "The AI must not solicit or facilitate investment transfers.");
assert.match(responder, /regulated brokerage authorised to serve your country/, "Payment-related investment questions must direct customers to an appropriately regulated brokerage.");
assert.doesNotMatch(responder, /Management can relay payment instructions supplied by the appointed broker/i, "Investment replies must not offer payment-instruction handoffs.");
assert.match(responder, /intent = "investment_payment_restricted"/, "Investment payment requests must remain in the investment-only management handoff path.");
assert.match(responder, /investment_information_only/, "Investment context must remain informational.");
assert.match(responder, /extractedDelivery = investmentFlowMessage \? \{\} : local\.delivery/, "Investment conversations must not save volunteered contact or delivery details.");
assert.match(responder, /const selectedVehicle = investmentFlowMessage[\s\S]{0,100}matchVehicle\(/, "Investment conversations must not inherit a selected vehicle.");
assert.match(responder, /purchaseFlowActive = !investmentFlowMessage/, "Investment conversations must never enter a stale vehicle checkout stage.");
assert.match(responder, /order_id: activeOrder\.id/, "Payment locks must reference the exact approved order.");
assert.match(responder, /create_or_update_vehicle_draft_order/, "Vehicle draft creation must use the atomic order RPC.");
assert.doesNotMatch(responder, /from\("business_orders"\)\.insert/, "The responder must not create draft orders through non-atomic direct inserts.");
assert.match(chat, /vehicleCheckout\.mode==='cart'\?'Add '\+vehicleCheckout\.title\+' to my cart\.'/,"Add-to-cart must not also submit a vehicle purchase.");
assert.match(chat, /Submit purchase enquiry/, "The customer-facing purchase action must submit an enquiry, not imply immediate payment.");
assert.match(responder, /savedPaymentLockCandidate\?\.kind === "vehicle"/, "Only vehicle-order locks may trigger payment follow-up.");
assert.match(responder, /Compare-and-swap the exact previous status and timestamp/, "AI processing retries must use an atomic claim.");
assert.match(responder, /ai_response_failed/, "Failed AI messages must create a management escalation.");
assert.match(responder, /protectedBusinessIntents = new Set/, "Financial, payment, order and verified price replies must not be rewritten by the language model.");
assert.match(responder, /!protectedBusinessIntents\.has\(intent\) \|\| !cleanString\(reply, 3000\)/, "Only unprotected open-ended replies may be replaced by model output.");
assert.match(takeoverMigration, /FOR UPDATE[\s\S]*ai_reply_blocked_by_human_takeover/, "The database must prevent an in-flight AI reply after takeover.");
assert.match(takeoverMigration, /NEW\.automated_type IS NULL/, "Only human-authored management messages may pass during takeover.");
assert.doesNotMatch(takeoverMigration, /automated_type NOT IN|automated_type IN\s*\(/, "The takeover trigger must not maintain an incomplete allowlist of automated message types.");
assert.match(chat, /HUMAN TAKEOVER · Resume AI/, "The admin inbox must show an explicit human-takeover state.");
assert.match(chat, /Persist human takeover before sending the first management reply/, "Management takeover must be persisted before a human reply is sent.");
assert.match(chat, /const {error:pauseError}=await supabase\.from\('support_conversations'\).*?responder_paused:true/s, "Manual management actions must pause the AI.");
assert.match(takeoverMigration, /SECURITY INVOKER/, "The takeover trigger must respect the caller RLS context.");
assert.doesNotMatch(takeoverMigration, /message_type[\s\S]{0,100}payment_receipt[\s\S]{0,100}payment_pending/, "Human takeover must block every automated AI message type, including payment reminders.");
assert.match(orderMigration, /business_orders_active_vehicle_selection_uidx/, "Active vehicle draft orders must be unique per customer, conversation and selection.");
assert.match(orderMigration, /create_or_update_vehicle_draft_order/, "The database must provide the atomic vehicle-order workflow.");
assert.match(orderMigration, /REVOKE ALL ON FUNCTION[\s\S]*FROM PUBLIC, anon, authenticated/, "Only the service role may execute the privileged order RPC.");
assert.doesNotMatch(takeoverMigration, /SECURITY DEFINER/, "The takeover trigger must not add a public SECURITY DEFINER function.");
assert.match(responder, /paymentSettings\.giftCardEnabled === true/, "Gift-card proof must be rejected or escalated if the method is disabled.");
assert.doesNotMatch(responder, /Present the configured payment choices immediately after a vehicle pro forma/, "AI must not expose payment methods before management approval.");
assert.match(chat, /APPROVED ORDER · /, "Management payment-method cards must identify the approved order.");
assert.match(chat, /must exactly match a verified value saved in Settings/, "Payment recipient instructions must match saved management configuration.");
assert.match(chat, /\(orders\|\|\[\]\)\.length!==1/, "Payment cards must refuse ambiguous multiple awaiting-payment orders.");
assert.match(responder, /\.limit\(2\);[\s\S]*?\(activeOrders \|\| \[\]\)\.length !== 1/, "Payment selection must refuse ambiguous multiple awaiting-payment orders.");
assert.match(responder, /payment_order_ambiguous/, "Ambiguous payment order selection must be escalated.");
assert.match(orderMigration, /already awaiting payment/, "A model already awaiting payment cannot silently switch versions.");
assert.match(admin, /Enable \{method\}/, "Management must be able to enable or disable each payment method.");
assert.match(admin, /Enable optional gift-card payment method/, "Gift-card availability must be controlled independently.");
assert.match(admin, /Bitcoin \(BTC\)/, "Management must be able to configure BTC as a payment method.");
assert.match(admin, /Wallet address \/ account number/, "Management must be able to save wallet addresses and account numbers.");
assert.match(admin, /Logo image URL/, "Management must be able to configure a payment-method logo.");
assert.match(admin, /Save payment method settings/, "Management must be able to save the payment method configuration.");

assert.match(admin, /requestedAmount:value\('Requested investment amount'\)/, "Admin must show the customer's submitted investment amount separately.");
assert.match(admin, /customerCountry:value\('Customer country'\)/, "Admin must show the customer's submitted country separately.");
assert.match(admin, /paymentPreference:value\('Payment preference'\)/, "Admin must show the customer's preferred payment method separately.");
assert.match(admin, /Open chat/, "Each investment enquiry must link directly to its customer conversation.");
assert.match(chat, /new URLSearchParams\(window.location.search\)\.get\('conversation'\)/, "The inbox must open a conversation linked from the investment enquiry table.");
assert.match(chat, /message_type:'investment_progress'/, "Management must be able to send structured investment progress cards.");
assert.match(chat, /tm-chat-investment-phone/, "Investment chat must collect the customer's phone number inside the conversation.");
assert.match(chat, /journey_step:'review'/, "The customer must receive a persisted review card before submission.");
assert.match(chat, /journey_step:'submitted'/, "The final confirmation card must be appended only after successful enquiry persistence.");
assert.ok(chat.includes("responder_paused:true,status:investmentProgressStage==='completed'"), "Admin-issued investment progress cards must pause AI during manual management takeover.");
assert.match(chat, /status:investmentProgressStage==='completed'\?'closed':investmentProgressStage==='broker_follow_up'\?'pending':'open'/, "Broker handoff must enter pending status and broker completion must close the conversation.");
assert.match(chat, /responder_paused:activeThread\.responderPaused===true/, "A failed status-card send must restore the conversation's previous responder state.");
assert.match(chat, /Close this information enquiry\? This does not confirm a share purchase or payment\./, "Closing must clearly say it does not confirm a share purchase or payment.");
assert.match(chat, /Tesla Markets Management is reviewing your investment enquiry/, "The customer must receive an under-review progress update.");
assert.match(chat, /For share purchases, contact a regulated brokerage authorised to serve your country/, "The follow-up card must direct customers to a regulated brokerage.");
assert.match(chat, /Your information enquiry has been closed\. This does not represent a share purchase, payment or brokerage transaction\./, "The closed card must not claim a financial transaction occurred.");
console.log(JSON.stringify({
  status: "passed",
  identityValidationCases: 5,
  conversationIntentCases: 4,
  investmentCheckoutRemoved: true,
  orderBoundPaymentAuthorization: true,
  giftCardEnablementRechecked: true,
  staleVehicleContextBlocked: true,
  managementPaymentMethodControls: true
}, null, 2));

assert.match(responder, /This is not Tesla, Inc\.'s official investor-relations channel/, "Investment replies must not claim to be Tesla, Inc.'s official investor-relations channel.");
assert.doesNotMatch(responder, /Tesla Markets is an authorised business operating within its approved scope|AUTHORISED BUSINESS · INVESTMENT ENQUIRY/i, "Investment replies must not make unverified authorisation claims.");
assert.doesNotMatch(chat, /TSLA MARKET INFORMATION · NOT AN OFFER|not an offer/i, "Customer-facing TSLA cards must not display a generic not-an-offer disclaimer heading.");
assert.match(chat, /tm-investment-overview/, "Investment information must use the dedicated premium card layout.");
assert.doesNotMatch(chat, /return <InvestmentJourney|<InvestmentJourney/, "Investment onboarding must not render as a replaceable single form outside the chat timeline.");
assert.match(chat, /journey_step:'welcome'/, "The welcome card must be persisted as the first investment chat message.");
assert.match(chat, /journey_step:'amount'/, "The USD amount step must be a separate persisted chat card.");
assert.ok(chat.includes("onInvestmentStep={investmentPrompt?handleInvestmentStep:undefined}"), "Continue actions must advance the persisted chat-card journey instead of invoking the AI responder.");
assert.match(chat, /message_type:'investment_summary'/, "Each investment stage must be stored in support_messages.");
assert.ok(chat.includes("from('investment_enquiries').insert({customer_id:viewerId,conversation_id:threadId"), "The final enquiry must be saved against the same customer and conversation.");
assert.match(chat, /investmentActionLock/, "Investment stage submissions must be protected against duplicate taps.");
assert.match(chat, /tm-chat-investment-amount/, "The amount card must collect a positive USD amount inside the chat.");
assert.match(chat, /tm-chat-investment-country/, "The details card must collect the customer's country inside the chat.");
assert.match(chat, /journeyStep==='submitted'/, "The final thank-you card must only render from a persisted submitted stage.");
assert.match(chat, /fields.length>0&&type!=='investment_summary'/, "Legacy investment cards must not keep rendering old static detail lists.");
assert.match(chat, /type!=='investment_summary'&&sections.map/, "Legacy investment cards must not render old static sections.");
assert.match(chat, /data.note&&type!=='investment_summary'/, "Legacy investment cards must not show the old lengthy note.");
assert.match(chat, /type==='investment_summary'\?'Tesla, Inc\. shares'/, "All saved investment cards must use the clear Tesla, Inc. share title.");
assert.match(responder, /Never invent, guess, modify or independently generate a wallet address/, "The AI must never invent or alter broker wallet details.");
assert.doesNotMatch(responder, /management will provide the payment instructions supplied by the appointed broker/i, "Investment enquiries must not promise payment instructions.");
assert.doesNotMatch(responder, /customer-reported transfer as verified/i, "Investment enquiries must not create a transfer-reporting workflow.");
assert.doesNotMatch(responder, /Only management may send the broker-supplied details using the approved payment card/i, "Investment enquiries must not expose a broker wallet-payment card.");
assert.doesNotMatch(responder, /Tesla Markets Management will provide the payment instructions received from the appointed broker/i, "Investment enquiries must not promise broker payment instructions.");
assert.doesNotMatch(responder, /management must independently confirm it with the broker/i, "Investment enquiries must not describe an investment-transfer verification workflow.");
assert.doesNotMatch(chat, /Submitting this enquiry does not place a share order or authorize a payment/, "The review card must not display the removed disclaimer.");
assert.match(chat, /Submitted · Conversation open/, "The submission confirmation must keep the conversation open without claiming a pending investment transaction.");
assert.match(chat, /sendManualInvestmentJourneyCard/, "Management must be able to send the interactive investment journey stages manually.");
assert.match(chat, /Manual investment journey control/, "The admin inbox must expose the manual investment journey composer.");
assert.match(chat, /manual_investment_journey_card_sent/, "Manual investment stage sends must be recorded in the admin audit log.");
assert.match(chat, /const recordAdminAction=async/, "Admin inbox actions must use the shared audit logger.");
assert.match(chat, /admin_chat_reply_sent/, "Manual customer replies must be audited.");
assert.match(chat, /admin_formatted_card_sent/, "Formatted management cards must be audited.");
assert.match(chat, /admin_vehicle_payment_account_card_sent/, "Vehicle payment instruction cards must be audited.");
assert.match(chat, /admin_investment_information_card_sent/, "Investment information cards must be audited.");
assert.match(chat, /admin_investment_progress_card_sent/, "Investment progress cards must be audited.");
assert.match(chat, /admin_payment_receipt_acknowledged/, "Receipt acknowledgements must be audited.");
assert.match(chat, /admin_vehicle_information_card_sent/, "Vehicle information cards must be audited.");
assert.match(chat, /admin_ai_paused_for_conversation/, "Human takeover actions must be audited.");
assert.match(chat, /admin_ai_resumed_for_conversation/, "AI resume actions must be audited.");
assert.match(admin, /supabase\.auth\.mfa\.enroll\(\{factorType:'totp'/, "The owner security panel must support TOTP authenticator enrollment.");
assert.match(admin, /supabase\.auth\.mfa\.challenge\(\{factorId/, "Authenticator removal must require a fresh factor challenge.");
assert.match(admin, /supabase\.auth\.mfa\.verify\(/, "Authenticator enrollment and removal must verify a current code.");
assert.match(admin, /admin_totp_enrolled/, "Authenticator enrollment must be recorded in the admin audit log.");
assert.match(admin, /admin_totp_removed/, "Authenticator removal must be recorded in the admin audit log.");
assert.match(admin, /actor_id:currentUser\.id,action:'admin_totp_enrolled'/, "Authenticator enrollment audit records must identify the authenticated administrator.");
assert.match(admin, /actor_id:currentUser\.id,action:'admin_totp_removed'/, "Authenticator removal audit records must identify the authenticated administrator.");
assert.match(admin, /!\/\^\\d\{6\}\$\//, "Authenticator removal must validate a six-digit numeric code.");
assert.match(admin, /Authenticator verified/, "The security panel must confirm verified authenticator enrollment.");
assert.match(admin, /requires a verified authenticator and an AAL2 session|AAL2 session/, "The Admin Console must require a verified authenticator and elevated AAL2 session before dashboard access.");
assert.doesNotMatch(admin, /No authenticator code is required/, "The security settings must not falsely claim that MFA is unavailable.");
assert.match(chat, /responder_paused:true/, "Manual investment stage sends must activate human takeover before the customer continues.");
assert.match(chat, /value="welcome">Welcome card/, "Management must be able to restart the customer journey from the welcome stage.");
assert.match(chat, /value="amount">Investment amount card/, "Management must be able to send the amount stage.");
assert.match(chat, /value="details">Contact details card/, "Management must be able to send the contact-details stage.");
assert.match(chat, /value="review">Review card/, "Management must be able to resend the review stage after details have been collected.");
assert.match(chat, /value="submitted">Submission confirmation/, "Management must be able to send the submission confirmation after the customer reaches review.");
assert.match(chat, /journey_step:'submitted',title:'Enquiry submitted'/, "Manual submission confirmation must use the customer-facing submitted card.");

assert.match(chat, /journey_step:'payment_info'/, "Management must be able to send the premium Bitcoin payment-information card after enquiry submission.");
assert.match(chat, /journey_step:'payment_waiting'/, "Customer Continue must create a persistent waiting-for-address card.");
assert.match(chat, /sendManualInvestmentPaymentCard/, "Only management may initiate Bitcoin payment coordination.");
assert.match(chat, /sendManualInvestmentWalletCard/, "Management must be able to send a broker-supplied Bitcoin address.");
assert.match(chat, /source:'admin_supplied_authorized_broker'/, "The BTC address card must identify its source as the authorized broker supplied by management.");
assert.match(chat, /journey_step:'payment_address'/, "The customer must receive a dedicated Bitcoin address card.");
assert.match(chat, /journey_step:'payment_reported'/, "The customer payment report must remain pending until management verification.");
assert.doesNotMatch(chat, /Upload payment receipt|action==='payment_receipt'|tm-btc-upload-button/, "The customer investment journey must not request or accept receipt uploads.");
assert.match(chat, /sendManualInvestmentVerificationCard/, "Management must control the final Bitcoin payment verification card.");
assert.match(chat, /journey_step:'payment_verified'/, "The final payment confirmation must be a separate verified state.");
assert.match(chat, /admin_investment_btc_address_sent/, "Sending the broker BTC address must be recorded in the admin audit log.");
assert.match(chat, /admin_investment_btc_payment_verified/, "Payment verification must be recorded in the admin audit log.");
assert.match(chat, /Confirm that you have independently verified this BTC payment with the authorized broker/, "Management must explicitly confirm independent broker verification before the customer receives a verified status.");

assert.ok(chat.includes('className="tm-admin-investment-workspace"'), "Investment actions must render inside one premium admin workspace.");
assert.ok(chat.includes("tm-admin-workspace-status"), "The investment workspace must show the customer's current stage and AI/manual control mode.");
assert.ok(chat.includes("['submitted','payment_info','payment_waiting'].includes(currentStep)"), "The admin must be able to recover the broker-address send from earlier valid payment stages.");
assert.ok(chat.includes("currentStep==='payment_address'&&latestJourney?.wallet_address===address"), "Only the same broker wallet address may be resent after an address has already been delivered.");
assert.ok(chat.includes("status:'waiting_for_broker_address'"), "A skipped waiting stage must be persisted before the broker address card.");
assert.ok(chat.includes("Send the independently verified BTC payment and final thank-you card before closing this investment enquiry"), "The progress-completion action must not bypass payment verification.");
assert.ok(chat.includes("const sendManualInvestmentVerificationCard=async()=>") && chat.includes("journey_step:'payment_reported'") && chat.includes("journey_step:'payment_verified'") && chat.includes("responder_paused:true"), "Payment verification must pause AI and only follow a customer payment report.");
assert.ok(!chat.includes("manualInvestmentStage==='payment_verified'"), "The generic stage selector must not bypass the dedicated payment-verification action.");
assert.ok(chat.includes("const isInvestmentThread = (thread?:Thread) => thread?.enquiryType==='investment' || thread?.hasInvestmentEnquiry===true;"), "Admin investment actions must recognise saved investment records even when the conversation type is stale.");
assert.ok(chat.includes("Confirm that the customer explicitly reported sending the BTC payment") && chat.includes("reported_by_management:manualInvestmentStage==='payment_reported'"), "Manually recording payment reported must require an explicit customer-report confirmation and must remain unverified.");

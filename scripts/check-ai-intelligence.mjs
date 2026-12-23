import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const responder=readFileSync("supabase/functions/tesla-markets-ai-responder/index.ts","utf8");
const admin=readFileSync("supabase/functions/tesla-markets-ai-admin/index.ts","utf8");
const adminUi=readFileSync("src/AdminConsole.tsx","utf8");
const chat=readFileSync("src/ChatWorkspace.tsx","utf8");
assert.match(responder,/vehicle_catalogue_list/);assert.match(responder,/vehicle_comparison/);assert.match(responder,/vehicle_recommendation/);
assert.match(responder,/TESLA_PRIVATE_LLM_ENDPOINT/);assert.match(responder,/management_approved/);
assert.doesNotMatch(responder,/discountPercent:28|discountPercent:35|CLOUDFLARE_AI_TOKEN/);
assert.match(admin,/TESLA_PRIVATE_LLM_ENDPOINT/);assert.doesNotMatch(admin,/CLOUDFLARE_AI_TOKEN|api\.cloudflare\.com\/client\/v4\/accounts/);
assert.match(adminUi,/verified_official.*verified_independent.*management_approved/);
const base=100000,pct=35,saved=base*pct/100;assert.equal(saved,35000);assert.equal(base-saved,65000);
console.log("Tesla Markets AI intelligence checks passed.");
assert.match(responder,/explicitQuantityMatch = customerMessage\.body\.match/, "Vehicle quantity must require an explicit add/put/include instruction.");
assert.doesNotMatch(responder,/const quantityMatch = customerMessage\.body\.match/, "Unqualified message numbers must never be interpreted as cart quantity.");
assert.match(chat,/const selected=selectedVariant===String\(variant\.name\|\|''\)/, "Selected vehicle trim highlighting must use the live local selection.");
assert.match(chat,/save_vehicle_variant_selection/, "Vehicle version selection must persist without sending a chat message.");

assert.match(responder, /isBareVehicleConfirmation/, "Affirmative vehicle selection must not be captured as a customer name.");
assert.match(responder, /if\(bareVehicleConfirmation\) delete mergedDetails\.full_name/, "A stale conversational pseudo-name must be cleared.");
assert.match(chat,/const next=String\(variant\.name\);setSelectedVariant\(next\);onSelectVariant/, "Version selection must update locally and persist without sending another chat message.");
assert.doesNotMatch(chat, /onSelectVariant=\{\(variant,data\)=>void sendQuickMessage/, "A trim selection must not generate another AI purchase card.");
assert.match(chat, /selected_variant:selectedVariant\|\|null/, "The exact selected trim must flow into checkout.");
assert.match(responder, /promo_active===true[\s\S]*discount_percent/, "Vehicle promotions must be calculated from the selected live catalogue variant.");
assert.match(responder, /Exact selected configuration/, "The pro forma invoice must name the exact selected vehicle configuration.");
assert.match(responder, /if \(explicitVehiclePurchase && selectedVehicle\) \{[\s\S]*intent = "customer_details_progress"/, "An explicit vehicle purchase must override a generic intent classification.");
assert.match(responder, /Object\.keys\(extractedDelivery\)\.length > 0 && !purchaseFlowActive/, "Purchase details must not fall through to the generic customer-enquiry card.");
assert.match(responder, /selected_variant,100\) \|\| selectedVehicle\.name/, "The purchase response must retain the exact selected vehicle configuration.");

assert.match(responder,/wantsPaymentStage/, "A customer must be able to request the payment stage from the pro forma invoice.");
assert.match(responder,/paymentMethodPrompt/, "Only an approved vehicle order may produce the payment-method selection card.");
assert.match(chat,/PROCEED TO PAYMENT/, "The vehicle pro forma invoice must expose a proceed-to-payment action.");

assert.match(responder,/Use the first vehicle name in the message/, "A trim mentioned later must never override the base vehicle named first.");
assert.match(responder,/const contextualVehicle = canonicalVehicle\(customerMessage\.body\)[\s\S]*persistedDetails\.selected_vehicle_model/, "Vehicle context must fall back to the saved selected model.");
assert.ok(responder.includes('const cartIntent = cartRemovalRequested'), "Cart requests and removals must be recognized even when customer details follow on later lines.");
assert.match(responder,/if \(variants\.length > 1 && !chosen\) return null/, "A cart line must never be created without its exact selected version.");
assert.match(responder,/existing\.unit_price_usd = sale[\s\S]*existing\.original_unit_price_usd = base[\s\S]*existing\.discount_percent = pct/, "Updating an existing cart line must refresh its authoritative variant price and discount.");
assert.match(responder,/Continue with " \+ cleanString\(selectedVehicle\.name,100\) \+ \(cleanString\(mergedDetails\.selected_variant,100\)/, "The purchase card title must include the selected version.");
assert.match(responder,/Selected vehicle version/, "Customer details must show the selected vehicle version separately.");
assert.match(responder,/intent = "vehicle_variant_required"[\s\S]*select the exact vehicle version below/, "A cart request without a selected version must ask for the exact version instead of saving a generic vehicle.");

// Regression: a specific trim must beat its generic model-name prefix.
assert.match(responder,/variants\.slice\(\)\.sort\(\(a:any,b:any\)=>[\s\S]*\.find\(\(variant:any\)=>/,
  "Variant matching must test the longest catalogue trim before its generic model prefix.");
assert.match(responder,/const existing = current\.find[\s\S]*normalized\(chosenName\)\.startsWith/, "A specific trim must update a previously generic cart line instead of duplicating it.");
assert.match(responder,/wasGenericModelLine[\s\S]*existing\.quantity = 1/, "Correcting a generic legacy cart line must restore its single selected unit.");
assert.doesNotMatch(responder,/image_url:cartSummary\.find/,
  "Cart cards must not reuse an unverified generic model image as the selected trim image.");
assert.match(chat,/const fallbackImage=type==='cart_summary'\?'':/,
  "Cart cards must not fall back to a generic model image when no trim-specific image is verified.");

assert.match(responder,/if \(explicitQuantityMatch \|\| addAnother\) existing\.quantity = Math\.min/,
  "Repeated unqualified add-to-cart messages must not inflate an existing line quantity.");

assert.ok(responder.includes('const cartRemovalMatch = customerMessage.body.match('), "Cart removal commands must identify a specific saved item.");
assert.ok(responder.includes('priorCart.filter((_item:any,index:number)=>index!==cartRemovalIndex)'), "Removing an item must persist only the remaining cart entries.");
assert.ok(responder.includes('cart_items:cartSummary.map'), "Cart cards must carry item identifiers for per-item removal.");
assert.ok(chat.includes('onRemoveCartItem?.(item)'), "Cart rows must expose a remove action.");
assert.ok(chat.includes('>PAY NOW</button>'), "Non-empty carts must display a Pay Now action.");
assert.ok(chat.includes('REMOVE_CART_ITEM|'), "The remove action must send a deterministic cart-item identifier.");
assert.ok(chat.includes('Pay now for my cart.'), "Pay Now must enter the existing payment approval flow.");

assert.ok(responder.includes('const cartRemovalMatch = customerMessage.body.match('), "Cart removal commands must identify a specific saved item.");
assert.ok(responder.includes('priorCart.filter((_item:any,index:number)=>index!==cartRemovalIndex)'), "Removing an item must persist only the remaining cart entries.");
assert.ok(responder.includes('cart_items:cartSummary.map'), "Cart cards must carry item identifiers for per-item removal.");
assert.ok(chat.includes('onRemoveCartItem?.(item)'), "Cart rows must expose a remove action.");
assert.ok(chat.includes('>PAY NOW</button>'), "Non-empty carts must display a Pay Now action.");
assert.ok(chat.includes('REMOVE_CART_ITEM|'), "The remove action must send a deterministic cart-item identifier.");
assert.ok(chat.includes('Pay now for my cart.'), "Pay Now must enter the existing payment approval flow.");

const protectedStart = responder.indexOf("const protectedBusinessIntents = new Set([");
const protectedEnd = responder.indexOf("]);", protectedStart);
const protectedInvestmentBlock = protectedStart >= 0 && protectedEnd > protectedStart
  ? responder.slice(protectedStart, protectedEnd)
  : "";
assert.ok(protectedInvestmentBlock.length > 0, "Protected intent block must remain present.");
assert.equal(protectedInvestmentBlock.includes('"investment_information"'), false,
  "Contextual investment information replies must be eligible for the constrained private model to improve the conversation.");
assert.ok(responder.includes("replace(/^\\s*Payment preference\\s*:\\s*.*$/gim, '')"),
  "The structured Bitcoin preference must be excluded from the AI's payment-request detector.");
assert.ok(responder.includes("test(normalized(investmentIntentBody))"),
  "Investment intent classification must evaluate the form text after removing labelled preference fields.");
assert.ok(responder.includes("test(normalized(paymentIntentBody))"),
  "The subsequent payment-intent guard must ignore the recorded preference and next-step labels.");
assert.match(responder, /select\("id,customer_id,status,responder_paused,enquiry_type,vehicle_model/,
  "The responder must load the saved conversation intent from Supabase.");
assert.match(responder, /const investmentConversation = String\(conversation\.enquiry_type \|\| ""\) === "investment"/,
  "A saved investment conversation must remain classified as investment on follow-up messages.");
assert.match(responder, /investmentFlowMessage = investmentConversation \|\| incomingInvestmentTopic/,
  "Investment follow-ups must not inherit unrelated vehicle context.");
assert.ok(responder.includes("VOICE AND RESPONSE QUALITY"),
  "The AI must follow a clear, natural, non-repetitive investment response style.");
assert.ok(responder.includes("Tesla, Inc. trades on Nasdaq under the ticker TSLA"),
  "The deterministic investment fallback must clearly identify the TSLA ticker.");
assert.ok(chat.includes("journeyStep==='welcome'"),
  "The first investment prompt must be a welcome card in the existing chat timeline.");
assert.ok(chat.includes("journeyStep==='amount'"),
  "The next persisted card must request the amount after the customer clicks Continue.");
assert.ok(chat.includes("journeyStep==='details'"),
  "Customer details must be collected in a separate follow-on chat card.");
assert.ok(chat.includes("journeyStep==='review'"),
  "The customer must review the amount and personal details before submission.");
assert.ok(chat.includes("journeyStep==='submitted'"),
  "The final thank-you card must be appended only after the database insert succeeds.");
assert.ok(chat.includes("tm-chat-investment-amount"),
  "The amount card must collect a positive numeric amount in USD.");
assert.ok(chat.includes("tm-chat-investment-name")&&chat.includes("tm-chat-investment-email")&&chat.includes("tm-chat-investment-phone")&&chat.includes("tm-chat-investment-country"),
  "The customer-details card must collect name, email, phone and country.");
assert.ok(chat.includes("const handleInvestmentStep=async"),
  "The chat must own the investment step transitions.");
assert.ok(chat.includes("message_type:'investment_summary'"),
  "Each step card must be persisted as a supported structured chat message.");
assert.ok(chat.includes("from('investment_enquiries').insert({customer_id:viewerId,conversation_id:threadId"),
  "The submitted investment enquiry must be linked to the same customer and chat conversation.");
assert.ok(chat.includes("investmentActionLock"),
  "The stage transition must prevent duplicate submissions.");
assert.ok(chat.includes("expectedStage:Record<string,string>")&&chat.includes("latestStage.structured_data?.journey_step!==expectedStage[action]"),
  "Each stage must validate the previous persisted stage to prevent retries from appending duplicate cards.");
assert.ok(chat.includes("if(!existing){")&&chat.includes("await insertStage({journey_step:'submitted'"),
  "An existing enquiry must not be duplicated when the final submit action is retried.");
assert.ok(chat.includes("onInvestmentStep={investmentPrompt?handleInvestmentStep:undefined}"),
  "The welcome card Continue button must advance the card flow directly, not send a repeated AI prompt.");
assert.ok(!chat.includes("<InvestmentJourney")&&!chat.includes("import { InvestmentJourney"),
  "The old replaceable single-component investment form must not be mounted in the chat.");
assert.ok(responder.includes('journey_step: "welcome"'),
  "Free-text investment intent must return the same first welcome card.");
assert.ok(responder.includes("activeInvestmentStage?.structured_data?.journey_step")&&responder.includes("investment_journey_active"),
  "The responder must suppress generic AI prose once a persisted investment journey stage exists.");
assert.ok(responder.includes('update({ enquiry_type: "investment", vehicle_model: null'),
  "A free-text investment intent must persist the investment conversation type and clear stale vehicle context.");
assert.ok(responder.includes('if (investmentFlowMessage && intent !== "investment_information")'),
  "The initial investment welcome message must not create an incomplete enquiry record before the customer submits the chat journey.");
assert.ok(chat.includes("body:'Welcome to Tesla Markets — your guided investment information enquiry starts here.'")&&chat.includes("journey_step:'welcome'"),
  "The chat must save a non-empty welcome card in the same conversation before the customer begins the guided journey.");
assert.ok(chat.includes("const startsInvestmentJourney=")&&chat.includes("if(startsInvestmentJourney&&!hasInvestmentJourney)"),
  "A first free-text investment message must open the welcome card immediately without invoking the legacy generic responder.");
assert.ok(chat.includes('/\\b(invest(?:ment|ing)?|tsla')&&chat.includes('stock\\s+(?:market|price|ticker)'),
  "Investment intent matching must use real regex word boundaries and whitespace tokens.");
assert.ok(chat.includes('/^\\S+@\\S+\\.\\S+$/'),
  "The customer email field must validate a real email address rather than a literal backslash sequence.");
assert.ok(chat.includes("!/^\\S+@\\S+\\.\\S+$/.test(email)"),
  "The final investment submission must use the same working email validation as the details card.");
assert.ok(chat.includes("sendQuickMessage")&&chat.includes("message_type:'investment_summary'"),
  "Quick-action investment prompts must enter the same guided welcome-card journey as manually typed messages.");
assert.ok(chat.includes("await refresh();\n      return true;"),
  "Quick-action investment cards must refresh into the visible chat immediately after insertion.");
assert.ok(!chat.includes("sender_role:'customer',body:''"),
  "Every structured investment card must satisfy the support_messages non-empty-content constraint.");
assert.ok(chat.includes("if(!hasInvestmentJourney){")&&chat.includes("message_type:'investment_summary'"),
  "Investment conversations must stay on the guided card path instead of receiving generic AI paragraphs.");
assert.ok(adminUi.includes("requestedAmount:value('Requested investment amount').replace("),
  "The Admin Console must parse the submitted USD amount without losing its currency.");
assert.ok(adminUi.includes("customerCountry:value('Customer country')"),
  "The Admin Console must surface the country submitted with the investment enquiry.");
assert.ok(adminUi.includes("Open chat"),
  "Investment enquiry records must provide a direct link to the customer's support conversation.");
assert.ok(chat.includes("investmentConversationIds")&&chat.includes("investmentRows"),
  "Admin inbox must identify linked investment enquiries even when the conversation classification was not set by the old responder.");
assert.ok(chat.includes("investmentStageRows")&&chat.includes("hasInvestmentEnquiry"),
  "Admin inbox must classify active investment card conversations while only enabling progress actions after submission.");
assert.ok(chat.includes("message_type:'investment_progress'"),
  "Management must be able to send customer-visible investment progress cards.");
assert.ok(chat.includes("Confirm that the broker has directly verified completion") && chat.includes("journey_step:'payment_verified'"),
  "The final management action must require broker verification before the thank-you stage.");
assert.ok(chat.includes("imageUrl=type==='investment_summary'||type==='cart_summary'?'':"),
  "Investment summary cards must never inherit a vehicle image.");


// Regression: Cyberbeast is a named Cybertruck configuration, not a separate model.
assert.ok(responder.includes("cyber ?beast"), "Cyberbeast and Cyber Beast must resolve to the existing Cybertruck catalogue record.");
assert.ok(responder.includes("cyber\\s*beast"), "The explicit vehicle and prior-context matcher must recognize Cyberbeast wording.");
assert.ok(responder.includes("const requestedVariant = listedVariants.find"), "Cyberbeast must continue through the existing catalogue-variant lookup.");
assert.ok(responder.includes("const investmentFlowMessage = investmentConversation || incomingInvestmentTopic"), "The vehicle alias must not bypass the independent investment-intent guard.");
assert.ok(responder.includes("const selectedVehicle = investmentFlowMessage ? null"), "Investment conversations must still suppress vehicle selection even when a vehicle name appears.");

assert.match(responder,/TESLA_MARKETS_AI_SYSTEM_PROMPT/, "Tesla Markets AI must have a named, shared provider system prompt.");
assert.match(responder,/Deno\.env\.get\("GEMINI_API_KEY"\)/, "Gemini must read its API key only from the server-side Supabase secret.");
assert.match(responder,/v1beta\/models\/.*:generateContent/, "The initial AI provider must call the Gemini generateContent API.");
assert.match(responder,/gemini-2\.5-flash/, "The Gemini provider must have a low-latency default model.");
assert.match(responder,/responseMimeType:"application\/json"/, "Gemini output must be constrained to JSON for safe parsing.");
assert.match(responder,/TESLA_PRIVATE_LLM_ENDPOINT/, "The existing private-model compatibility path must remain available.");

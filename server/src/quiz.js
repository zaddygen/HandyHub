// Skill quiz for new workers: 10 questions per trade. Each attempt draws RULES.quizQuestions of them at random,
// so a worker who re-applies gets a different set. `answer` is the index of the right choice (never sent to the browser).
import crypto from 'node:crypto';
import { RULES } from './config.js';

export const QUIZ_BANK = {
  Electrical: [
    { q: 'Before working on a household circuit, what should you do first?', choices: ['Test it with a wet hand', 'Switch off the breaker and confirm there is no power with a tester', 'Work quickly while the power is on'], answer: 1 },
    { q: 'Standard household outlet voltage in the Philippines is about:', choices: ['110V', '220V', '380V'], answer: 1 },
    { q: 'What is the power frequency used in Philippine homes?', choices: ['50 Hz', '60 Hz', '100 Hz'], answer: 1 },
    { q: 'Which wire color is commonly used for the grounding (earth) conductor?', choices: ['Red', 'Black', 'Green, or green with a yellow stripe'], answer: 2 },
    { q: 'A breaker trips whenever the rice cooker and the ref run together. What is the safe fix?', choices: ['Replace it with a bigger breaker right away', 'Check the load and wire size, then move one appliance to another circuit', 'Tape the breaker so it stays on'], answer: 1 },
    { q: 'Which tool do you use to check if a wire still has power?', choices: ['Voltage tester or multimeter', 'Tape measure', 'Pliers'], answer: 0 },
    { q: 'Where is a GFCI / RCD (ground-fault protection) most needed?', choices: ['Bedroom ceiling lights', 'Wet areas like bathrooms and kitchens', 'Doorbell wiring'], answer: 1 },
    { q: 'A common wire size for a 20A general-purpose outlet circuit is:', choices: ['0.75 mm²', '3.5 mm²', '22 mm²'], answer: 1 },
    { q: 'An outlet smells burnt and the cover is discolored. What do you do?', choices: ['Turn off the circuit and fix or replace the loose connection and outlet', 'Spray it with water to cool it down', 'Leave it, it is normal for old outlets'], answer: 0 },
    { q: 'Electrical installations in the Philippines follow which code?', choices: ['Philippine Electrical Code (PEC)', 'National Building Code only', 'No code is needed for homes'], answer: 0 },
  ],
  Plumbing: [
    { q: 'A faucet that keeps dripping usually needs a new:', choices: ['Washer or cartridge', 'Water meter', 'Pipe elbow'], answer: 0 },
    { q: 'What tape is wrapped on threaded pipe joints to stop leaks?', choices: ['Electrical tape', 'Teflon (PTFE) tape', 'Masking tape'], answer: 1 },
    { q: 'What is the purpose of a P-trap under a sink?', choices: ['It holds water that blocks sewer smell from coming up', 'It makes the water hotter', 'It increases water pressure'], answer: 0 },
    { q: 'Which pipe is suitable for hot water lines?', choices: ['Regular PVC', 'PPR pipe joined by heat fusion', 'Garden hose'], answer: 1 },
    { q: 'Before repairing a leaking pipe, what should you do first?', choices: ['Shut off the main valve or the angle valve', 'Turn the water pressure up to find the leak', 'Cover it with tape while the water runs'], answer: 0 },
    { q: 'A toilet keeps running after flushing. What is the most likely cause?', choices: ['A worn flapper or a faulty fill valve', 'A clogged kitchen sink', 'The water meter'], answer: 0 },
    { q: 'When joining PVC pipe with solvent cement, what is correct?', choices: ['Apply cement on a wet, dirty pipe', 'Clean both ends, apply cement, push together and hold for a moment', 'Use plenty of cement on the inside of the pipe'], answer: 1 },
    { q: 'A drain is slow. What is a safe first step?', choices: ['Mix different drain chemicals together', 'Use a plunger or a drain snake', 'Pour in cement'], answer: 1 },
    { q: 'Horizontal drain pipes should be laid:', choices: ['Perfectly flat', 'With a small downward slope (about 2%) toward the outlet', 'Sloping up toward the outlet'], answer: 1 },
    { q: 'Only one faucet in the house has weak water flow. What do you check first?', choices: ['The faucet aerator for dirt or sand', 'The main water tank', 'The water bill'], answer: 0 },
  ],
  Aircon: [
    { q: 'How often should split-type aircon filters be cleaned with regular use?', choices: ['Every 2 to 4 weeks', 'Every 2 years', 'Never'], answer: 0 },
    { q: 'Which refrigerant is common in newer inverter split-type aircons?', choices: ['R32', 'R12', 'Plain water'], answer: 0 },
    { q: 'An indoor unit drips water into the room. What is the most likely cause?', choices: ['A clogged drain line or dirty evaporator coil', 'The remote battery is low', 'The room is too small'], answer: 0 },
    { q: 'What should you do before cleaning or opening an aircon unit?', choices: ['Switch off the breaker or unplug the unit', 'Set it to the coldest setting', 'Spray water into the outlet'], answer: 0 },
    { q: 'What should you do with refrigerant when removing a unit?', choices: ['Release it into the air', 'Recover it with proper equipment', 'Mix it with water'], answer: 1 },
    { q: 'Ice forms on the indoor coil. What is a common cause?', choices: ['Low airflow from a dirty filter, or low refrigerant', 'The unit is brand new', 'The room is too dark'], answer: 0 },
    { q: 'Which tool reads the refrigerant pressures of a system?', choices: ['Manifold gauge set', 'Hammer', 'Spirit level'], answer: 0 },
    { q: 'For energy saving, a commonly recommended thermostat setting is around:', choices: ['16°C', '25°C', '35°C'], answer: 1 },
    { q: 'Where should the outdoor unit (condenser) be placed?', choices: ['In a closed cabinet', 'In a shaded spot with free space for airflow', 'Facing a wall with no gap'], answer: 1 },
    { q: 'Why do you vacuum the lines with a vacuum pump after installation?', choices: ['To remove air and moisture before releasing refrigerant', 'To clean the outdoor fan', 'It is not needed'], answer: 0 },
  ],
  Carpentry: [
    { q: 'To protect wood from termites, you should use:', choices: ['Treated wood or a termite treatment', 'Wet untreated wood', 'Paint only on one side'], answer: 0 },
    { q: 'What does "measure twice, cut once" mean?', choices: ['Cut first and measure later', 'Check your measurement before cutting to avoid waste', 'Always cut two pieces'], answer: 1 },
    { q: 'Why do you drill a pilot hole before driving a screw near the edge of a board?', choices: ['To keep the wood from splitting', 'To make the screw weaker', 'To save screws'], answer: 0 },
    { q: 'Which tool checks if a shelf is perfectly horizontal?', choices: ['Spirit level', 'Chisel', 'Hand saw'], answer: 0 },
    { q: 'Which joint is known as one of the strongest for drawer corners?', choices: ['Dovetail joint', 'Butt joint with tape', 'Glue only'], answer: 0 },
    { q: 'How do you check that a corner is square using the 3-4-5 method?', choices: ['Mark 3 on one side and 4 on the other; the diagonal should be 5', 'Use three nails and four screws', 'Measure 3, 4 and 5 meters of wood'], answer: 0 },
    { q: 'When sanding wood, what is the right order?', choices: ['Fine grit first, then coarse', 'Coarse grit first, then finer grits', 'Only the coarsest grit'], answer: 1 },
    { q: 'When using a circular saw, which is safe practice?', choices: ['Remove the blade guard to see better', 'Keep the guard on, wear eye protection and keep both hands clear of the blade', 'Hold small pieces with your fingers near the blade'], answer: 1 },
    { q: 'After applying wood glue to a joint, you should:', choices: ['Clamp it until the glue sets', 'Use it right away', 'Wash the glue off'], answer: 0 },
    { q: 'A wooden door sticks during the rainy season. Why?', choices: ['The wood absorbs moisture and swells', 'The hinges got lighter', 'The paint is too new'], answer: 0 },
  ],
  'Appliance repair': [
    { q: 'What must you do before opening an appliance for repair?', choices: ['Unplug it and discharge any capacitors', 'Keep it plugged in to test while opening', 'Pour water on it to cool it down'], answer: 0 },
    { q: 'Why is a microwave oven dangerous to open even when unplugged?', choices: ['Its high-voltage capacitor can still hold a deadly charge', 'The door is heavy', 'It has no dangerous parts'], answer: 0 },
    { q: 'A ref runs but cools poorly. What is a good first check?', choices: ['Clean the condenser coils and check the door gasket', 'Replace the whole ref', 'Turn it upside down'], answer: 0 },
    { q: 'A washing machine will not drain. What do you check first?', choices: ['The drain hose and the pump filter for clogs', 'The power cord color', 'The detergent brand'], answer: 0 },
    { q: 'A multimeter continuity test is used to:', choices: ['Check if a fuse or heating element is broken (open)', 'Measure the weight of a part', 'Clean contacts'], answer: 0 },
    { q: 'An electric fan spins slowly and is hard to turn by hand. What is the likely fix?', choices: ['Clean and oil the motor bushing or bearings', 'Use a longer cord', 'Add more blades'], answer: 0 },
    { q: 'A rice cooker does not heat at all. A common cause is:', choices: ['A blown thermal fuse', 'Too much rice', 'The lid is the wrong color'], answer: 0 },
    { q: 'Is it safe to replace a blown fuse with a higher-rated fuse?', choices: ['Yes, it lasts longer', 'No, it can let wires overheat and cause a fire', 'Only on weekends'], answer: 1 },
    { q: 'The customer\'s appliance is still under warranty. What should you advise?', choices: ['Opening it yourself may void the warranty; the authorized service center may repair it for free', 'Warranties do not matter', 'Always open it first'], answer: 0 },
    { q: 'What is the purpose of the ground (third) prong on a plug?', choices: ['It gives fault current a safe path so the user does not get shocked', 'It makes the plug look better', 'It increases the voltage'], answer: 0 },
  ],
};

const bank = (trade) => QUIZ_BANK[trade] || QUIZ_BANK.Electrical;

// Picks RULES.quizQuestions random question numbers from the trade's bank (Fisher–Yates shuffle).
export function drawQuiz(trade) {
  const ids = bank(trade).map((_, i) => i);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids.slice(0, RULES.quizQuestions);
}

// What the browser gets: questions and choices, no answers
export const publicQuestions = (trade, ids) => ids.map((id) => ({ id, q: bank(trade)[id].q, choices: bank(trade)[id].choices }));

// answers[k] = the chosen index for ids[k]
export const score = (trade, ids, answers) =>
  ids.reduce((n, id, k) => n + (Number(answers?.[k]) === bank(trade)[id].answer ? 1 : 0), 0);

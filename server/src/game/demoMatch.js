import { Match } from '../models/Match.js';

export const DEMO_MATCH_ID = 'demo';

// Invented teams and players, listed in batting order. The last five bowl.
const demoMatch = {
  name: 'Mumbai Monsoons vs Hyderabad Hawks',
  oversPerInnings: 10,
  teams: [
    {
      name: 'Mumbai Monsoons',
      shortName: 'MUM',
      players: [
        'Arjun Salvi', 'Rohan Desai', 'Kabir Naik', 'Vivaan Rane', 'Dev Kulkarni',
        'Imran Sheikh', 'Nikhil Pawar', 'Sahil Gokhale', 'Yash Thakkar', 'Omkar Jadhav',
        'Farhan Qazi',
      ],
    },
    {
      name: 'Hyderabad Hawks',
      shortName: 'HYD',
      players: [
        'Karthik Varma', 'Aditya Rao', 'Sameer Ali', 'Pranav Reddy', 'Tarun Goud',
        'Zaid Hussain', 'Manoj Yadav', 'Ravi Teja', 'Nitin Chary', 'Arif Khan',
        'Surya Prasad',
      ],
    },
  ],
};

export async function ensureDemoMatch() {
  await Match.updateOne(
    { _id: DEMO_MATCH_ID },
    { $setOnInsert: demoMatch },
    { upsert: true },
  );
}
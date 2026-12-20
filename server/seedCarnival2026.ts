import {
  createPlayerRow,
  createTeamRow,
  createTournamentRow,
  db,
  listTournaments,
} from './db.ts';

interface SeedTeamDef {
  name: string;
  shortCode: string;
  accentColor: string;
  captainName?: string;
  players: Array<{ name: string; isCaptain?: boolean }>;
}

interface SeedEventDef {
  name: string;
  edition: string;
  startDate: string;
  endDate: string;
  swissRounds: number;
  dailyStartTime: string;
  teams: SeedTeamDef[];
}

// Ordered Kid's -> Women's -> Men's so listTournaments() (ORDER BY created_at DESC) shows Men's, Women's, Kid's
const CARNIVAL_2026_EVENTS: SeedEventDef[] = [
  {
    name: "7 PD Carnival 2026 - Kid's Basketball Shooting",
    edition: "Kid's Team Event",
    startDate: '2026-12-06',
    endDate: '2026-12-06',
    swissRounds: 3,
    dailyStartTime: '10:15',
    teams: [
      {
        name: 'A Wing',
        shortCode: 'AK',
        accentColor: '#1B365D',
        players: [
          { name: 'Samrat Sourya' },
          { name: 'Ishaan Jadhav' },
          { name: 'Hriday Maheshwari' },
          { name: 'Sanand Kshirsagar' },
          { name: 'Myra Ashrit' },
          { name: 'Avani Sudhir Lamkhede' },
        ],
      },
      {
        name: 'B1 Wing',
        shortCode: 'B1K',
        accentColor: '#EA580C',
        players: [
          { name: 'Shaunak Dhotarkar' },
          { name: 'Ariv Shrivastava' },
          { name: 'Arjun Aniket Kadam' },
          { name: 'Sahaj Ameta' },
          { name: 'Arav Powar' },
          { name: 'Kanishka Agarwal' },
          { name: 'Darsh Sonwane' },
        ],
      },
      {
        name: 'B2 Wing',
        shortCode: 'B2K',
        accentColor: '#D97706',
        players: [
          { name: 'Advay Desai' },
          { name: 'Hreansh Dhole' },
          { name: 'Advik Peteria' },
          { name: 'Hrishikesh Kulkarni' },
          { name: 'Arohi Powar' },
          { name: 'Shivraj Ghule' },
          { name: 'Samaira Yannewar' },
        ],
      },
      {
        name: 'C Wing',
        shortCode: 'CK',
        accentColor: '#15803D',
        captainName: 'Avani Chakraborty',
        players: [
          { name: 'Avani Chakraborty', isCaptain: true },
          { name: 'Advik Negi' },
          { name: 'Arnav Dongare' },
          { name: 'Kavish' },
          { name: 'Aayansh Singh' },
          { name: 'Veer Jain' },
          { name: 'Kiyaan Singhal' },
        ],
      },
      {
        name: 'D Wing',
        shortCode: 'DK',
        accentColor: '#0284C7',
        players: [
          { name: 'Anushil Labhe' },
          { name: 'Arav Sule' },
          { name: 'Ayan Omble' },
          { name: 'Bhavit Dayal' },
          { name: 'Ishanvi Patil' },
          { name: 'Prabhas Somwanshi' },
          { name: 'Saanvi Patil' },
          { name: 'Viswa Bhange' },
        ],
      },
      {
        name: 'G Wing',
        shortCode: 'GK',
        accentColor: '#CA8A04',
        players: [],
      },
      {
        name: 'HI Wing',
        shortCode: 'HIK',
        accentColor: '#0F766E',
        players: [
          { name: 'Ridhansh Toshniwal' },
          { name: 'Aaria Shinde' },
          { name: 'Mitansh Toshniwal' },
        ],
      },
    ],
  },
  {
    name: "7 PD Carnival 2026 - Women's Basketball Shooting",
    edition: "Women's Team Event",
    startDate: '2026-12-06',
    endDate: '2026-12-06',
    swissRounds: 3,
    dailyStartTime: '07:30',
    teams: [
      {
        name: 'A1 Wing',
        shortCode: 'A1W',
        accentColor: '#1B365D',
        players: [
          { name: 'Priyanka Patil' },
          { name: 'Deepa Shetty' },
          { name: 'Aarti Sehra' },
          { name: 'Deepti Dalvi' },
          { name: 'Priyanka Kolhe' },
        ],
      },
      {
        name: 'A2 Wing',
        shortCode: 'A2W',
        accentColor: '#2563EB',
        players: [
          { name: 'Bharvi Chaudhary' },
          { name: 'Anita' },
          { name: 'Ritu' },
          { name: 'Prachi' },
          { name: 'Pallavi M' },
        ],
      },
      {
        name: 'B Wing',
        shortCode: 'BW',
        accentColor: '#EA580C',
        players: [
          { name: 'Sneha' },
          { name: 'Shital Dhole' },
          { name: 'Akanksha Peteria' },
          { name: 'Shivani Kohli' },
          { name: 'Vrushali Powar' },
          { name: 'Shweta Agarwal' },
        ],
      },
      {
        name: 'C Wing',
        shortCode: 'CW',
        accentColor: '#15803D',
        captainName: 'Purva Patil',
        players: [
          { name: 'Purva Patil', isCaptain: true },
          { name: 'Neha Singh' },
          { name: 'Nishita Patil' },
          { name: 'Suwarna Dongare' },
          { name: 'Priyanka Negi' },
          { name: 'Shreya Kalekar' },
        ],
      },
      {
        name: 'D Wing',
        shortCode: 'DW',
        accentColor: '#0284C7',
        players: [
          { name: 'Neha Somwanshi' },
          { name: 'Pooja Kable' },
          { name: 'Priya Tavdare' },
          { name: 'Shruti Ashwin Sutar' },
          { name: 'Snehal Patil' },
          { name: 'Sonal Umesh Bhoyar' },
          { name: 'Swati Bhange' },
        ],
      },
      {
        name: 'E1 Wing',
        shortCode: 'E1W',
        accentColor: '#7C3AED',
        players: [],
      },
      {
        name: 'E2 Wing',
        shortCode: 'E2W',
        accentColor: '#9333EA',
        players: [],
      },
      {
        name: 'F Wing',
        shortCode: 'FW',
        accentColor: '#B91C1C',
        players: [
          { name: 'Pooja Subbaraman' },
          { name: 'Monika Amit Patel' },
          { name: 'Prajakta Deshmukh' },
          { name: 'Megha Jivanagi' },
          { name: 'Jayashree Sushant Mane' },
        ],
      },
      {
        name: 'G Wing',
        shortCode: 'GW',
        accentColor: '#CA8A04',
        players: [],
      },
      {
        name: 'HI Wing',
        shortCode: 'HIW',
        accentColor: '#0F766E',
        players: [
          { name: 'Ankita' },
          { name: 'Arya Dhumal' },
          { name: 'Heena Purswani' },
          { name: 'Neeta Juikar' },
          { name: 'Sarita Nilesh Mulik' },
          { name: 'Shrukla' },
          { name: 'Vijayshila Dhumal' },
        ],
      },
    ],
  },
  {
    name: "7 PD Carnival 2026 - Men's Basketball Shooting",
    edition: "Men's Team Event",
    startDate: '2026-12-05',
    endDate: '2026-12-05',
    swissRounds: 3,
    dailyStartTime: '07:30',
    teams: [
      {
        name: 'A1 Wing',
        shortCode: 'A1M',
        accentColor: '#1B365D',
        players: [
          { name: 'Asif Tamboli' },
          { name: 'Abhishek Karkamkar' },
          { name: 'Ranjit Savant' },
          { name: 'Abhishek Kenkre' },
          { name: 'Pandurang Biradar' },
          { name: 'Shreyas Mohite' },
          { name: 'Digvijay Rajurkar' },
          { name: 'Amol Anil Patil' },
        ],
      },
      {
        name: 'A2 Wing',
        shortCode: 'A2M',
        accentColor: '#2563EB',
        players: [
          { name: 'Hariom Thakare' },
          { name: 'Yogesh Jadhav' },
          { name: 'Sukesh Shetty' },
          { name: 'Rajshekhar Sampathkumar' },
          { name: 'Sarvesh Saswadkar' },
          { name: 'Shrikant M' },
          { name: 'Amit Chougule' },
        ],
      },
      {
        name: 'B Wing',
        shortCode: 'BM',
        accentColor: '#EA580C',
        players: [
          { name: 'Mahesh Dhole' },
          { name: 'Aniket Shrikant Kadam' },
          { name: 'Rahul Powar' },
          { name: 'Sahir Jangam' },
          { name: 'Vijay Vachhane' },
          { name: 'Vikas Paliwal' },
          { name: 'Rajiv Kumar Srivastava' },
          { name: 'Siddharth Gupta' },
          { name: 'Aditya Ghule' },
        ],
      },
      {
        name: 'C1 Wing',
        shortCode: 'C1M',
        accentColor: '#15803D',
        captainName: 'Aayush Chaudhary',
        players: [
          { name: 'Aayush Chaudhary', isCaptain: true },
          { name: 'Rudra Pathak' },
          { name: 'Ajit Sarwale' },
          { name: 'Abhinav Singh' },
          { name: 'Ganesh U' },
          { name: 'Gaurav U' },
          { name: 'Deepak Negi' },
          { name: 'Lalit' },
        ],
      },
      {
        name: 'C2 Wing',
        shortCode: 'C2M',
        accentColor: '#0D9488',
        captainName: 'Raju Nayak Rathod',
        players: [
          { name: 'Raju Nayak Rathod', isCaptain: true },
          { name: 'Abie' },
          { name: 'PD' },
          { name: 'Dhiraj Kumar Singh' },
          { name: 'Rajesh Chaudhary' },
          { name: 'Amol Dongare' },
          { name: 'Dilip Upadhyay' },
          { name: 'Abhishek Jain' },
        ],
      },
      {
        name: 'D Wing',
        shortCode: 'DM',
        accentColor: '#0284C7',
        players: [
          { name: 'Amol Bavaskar' },
          { name: 'Ashwin Sutar' },
          { name: 'Harsh Munot' },
          { name: 'Jimit Dave' },
          { name: 'Kunal Patil' },
          { name: 'Mahesh Potdar' },
          { name: 'Riten Thakkar' },
        ],
      },
      {
        name: 'E1 Wing',
        shortCode: 'E1M',
        accentColor: '#7C3AED',
        players: [],
      },
      {
        name: 'E2 Wing',
        shortCode: 'E2M',
        accentColor: '#9333EA',
        players: [],
      },
      {
        name: 'F Wing',
        shortCode: 'FM',
        accentColor: '#B91C1C',
        captainName: 'Sumeet Nainwar',
        players: [
          { name: 'Sumeet Nainwar', isCaptain: true },
          { name: 'Manish Mishra' },
          { name: 'Rahul Sonar' },
          { name: 'Amit Patel' },
          { name: 'Akshay Jadhav' },
          { name: 'Sushant Mane' },
          { name: 'Sandeep Jagtap' },
          { name: 'Mayur Patil' },
          { name: 'Jayesh Deore' },
          { name: 'Sameer Aher' },
          { name: 'Nikhil Kurhade' },
        ],
      },
      {
        name: 'G1 Wing',
        shortCode: 'G1M',
        accentColor: '#CA8A04',
        players: [
          { name: 'Akash Singh' },
          { name: 'Tarun' },
          { name: 'Shravan Rane' },
          { name: 'Himanshu' },
          { name: 'Shrikant' },
          { name: 'Shon' },
        ],
      },
      {
        name: 'G2 Wing',
        shortCode: 'G2M',
        accentColor: '#D97706',
        players: [
          { name: 'Abhijit' },
          { name: 'Anand K' },
          { name: 'Sarang' },
          { name: 'Rahul' },
          { name: 'Anand G' },
          { name: 'Sangram' },
          { name: 'Suraj' },
        ],
      },
      {
        name: 'HI Wing',
        shortCode: 'HIM',
        accentColor: '#0F766E',
        players: [
          { name: 'Akshay Kulkarni' },
          { name: 'Hitesh Gardi' },
          { name: 'Kartikeya Bagauli' },
          { name: 'Kiran Juikar' },
          { name: 'Manish Assudani' },
          { name: 'Nitin Patil' },
          { name: 'Pradyumna Juikar' },
          { name: 'Rohit Kashyap' },
          { name: 'SK' },
        ],
      },
    ],
  },
];

function sleepMs(ms: number) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    // brief pause to ensure distinct created_at timestamps for display ordering
  }
}

export function seedThreeCarnivalEventsIfMissing() {
  const existing = listTournaments();
  const existingByName = new Map(existing.map((t) => [t.name.toLowerCase(), t]));
  const summary: Array<{ name: string; teams: number; players: number; updated?: boolean; skipped?: boolean }> = [];

  for (const ev of CARNIVAL_2026_EVENTS) {
    const found = existingByName.get(ev.name.toLowerCase());
    if (found) {
      db.prepare(
        `UPDATE tournaments
         SET format = 'swiss',
             start_date = ?,
             end_date = ?,
             swiss_rounds = ?,
             parallel_courts = 2,
             daily_start_time = ?,
             slot_duration_minutes = 15,
             round_break_minutes = 10,
             updated_at = ?
         WHERE id = ?`
      ).run(
        ev.startDate,
        ev.endDate,
        ev.swissRounds,
        ev.dailyStartTime,
        new Date().toISOString(),
        found.id
      );
      summary.push({ name: ev.name, teams: 0, players: 0, updated: true });
      continue;
    }

    sleepMs(15);
    db.exec('BEGIN');
    try {
      const trn = createTournamentRow({
        name: ev.name,
        edition: ev.edition,
        venue: '7 Plumeria Drive Full Basketball Court (Ring A & Ring B)',
        startDate: ev.startDate,
        endDate: ev.endDate,
        halfDurationSeconds: 300,
        winPoints: 2,
        lossPoints: 0,
        format: 'swiss',
        swissRounds: ev.swissRounds,
        parallelCourts: 2,
        dailyStartTime: ev.dailyStartTime,
        slotDurationMinutes: 15,
        roundBreakMinutes: 10,
        status: 'upcoming',
      });

      let playerCount = 0;
      for (const teamDef of ev.teams) {
        const team = createTeamRow({
          tournamentId: trn.id,
          groupId: '',
          name: teamDef.name,
          shortCode: teamDef.shortCode,
          captainName: teamDef.captainName || '',
          accentColor: teamDef.accentColor,
        });

        for (const p of teamDef.players) {
          createPlayerRow({
            tournamentId: trn.id,
            teamId: team.id,
            name: p.name,
            jerseyNumber: '',
            isCaptain: Boolean(p.isCaptain),
          });
          playerCount += 1;
        }
      }

      db.exec('COMMIT');
      summary.push({ name: ev.name, teams: ev.teams.length, players: playerCount });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  return summary;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const result = seedThreeCarnivalEventsIfMissing();
  console.log(JSON.stringify(result, null, 2));
}

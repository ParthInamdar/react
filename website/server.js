const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const cors = require('cors');
const bodyParser = require('body-parser');
const axios = require('axios');
const path = require('path');

const app = express();
const PORT = 3000;

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, 'public')));

// Database setup
const db = new sqlite3.Database('./hydration.db', (err) => {
    if (err) {
        console.error('Error opening database:', err);
    } else {
        console.log('Connected to SQLite database');
        initializeDatabase();
    }
});

function initializeDatabase() {
    db.serialize(() => {
        // Users table
        db.run(`CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE,
            weight REAL,
            activity_level TEXT,
            daily_goal INTEGER,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        // Hydration logs table
        db.run(`CREATE TABLE IF NOT EXISTS hydration_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            amount INTEGER,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users (id)
        )`);

        // Achievements table
        db.run(`CREATE TABLE IF NOT EXISTS achievements (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            achievement_type TEXT,
            achievement_date DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users (id)
        )`);

        // Streaks table
        db.run(`CREATE TABLE IF NOT EXISTS streaks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            current_streak INTEGER DEFAULT 0,
            longest_streak INTEGER DEFAULT 0,
            last_drink_date DATE,
            FOREIGN KEY (user_id) REFERENCES users (id)
        )`);
    });
}

// API Routes

// Create or update user
app.post('/api/users', (req, res) => {
    const { username, weight, activity_level } = req.body;
    
    const activityMultiplier = {
        'sedentary': 35,
        'light': 40,
        'moderate': 45,
        'active': 50,
        'very-active': 55
    };

    const dailyGoal = Math.round(weight * activityMultiplier[activity_level]);

    db.get('SELECT * FROM users WHERE username = ?', [username], (err, user) => {
        if (err) {
            res.status(500).json({ error: err.message });
            return;
        }

        if (user) {
            // Update existing user
            db.run(
                'UPDATE users SET weight = ?, activity_level = ?, daily_goal = ? WHERE username = ?',
                [weight, activity_level, dailyGoal, username],
                (err) => {
                    if (err) {
                        res.status(500).json({ error: err.message });
                    } else {
                        res.json({ ...user, weight, activity_level, daily_goal: dailyGoal });
                    }
                }
            );
        } else {
            // Create new user
            db.run(
                'INSERT INTO users (username, weight, activity_level, daily_goal) VALUES (?, ?, ?, ?)',
                [username, weight, activity_level, dailyGoal],
                function(err) {
                    if (err) {
                        res.status(500).json({ error: err.message });
                    } else {
                        // Initialize streak for new user
                        db.run(
                            'INSERT INTO streaks (user_id, current_streak, longest_streak) VALUES (?, 0, 0)',
                            [this.lastID]
                        );
                        res.json({ id: this.lastID, username, weight, activity_level, daily_goal: dailyGoal });
                    }
                }
            );
        }
    });
});

// Get user data
app.get('/api/users/:username', (req, res) => {
    db.get('SELECT * FROM users WHERE username = ?', [req.params.username], (err, user) => {
        if (err) {
            res.status(500).json({ error: err.message });
        } else if (!user) {
            res.status(404).json({ error: 'User not found' });
        } else {
            res.json(user);
        }
    });
});

// Log water intake
app.post('/api/hydration', (req, res) => {
    const { username, amount } = req.body;

    db.get('SELECT * FROM users WHERE username = ?', [username], (err, user) => {
        if (err || !user) {
            res.status(404).json({ error: 'User not found' });
            return;
        }

        const today = new Date().toISOString().split('T')[0];
        
        db.run(
            'INSERT INTO hydration_logs (user_id, amount) VALUES (?, ?)',
            [user.id, amount],
            function(err) {
                if (err) {
                    res.status(500).json({ error: err.message });
                    return;
                }

                // Update streak
                updateStreak(user.id, today);

                // Check for achievements
                checkAchievements(user.id, user.daily_goal);

                res.json({ 
                    success: true, 
                    id: this.lastID,
                    amount,
                    timestamp: new Date().toISOString()
                });
            }
        );
    });
});

// Get today's hydration data
app.get('/api/hydration/:username/today', (req, res) => {
    const today = new Date().toISOString().split('T')[0];
    
    db.get('SELECT * FROM users WHERE username = ?', [req.params.username], (err, user) => {
        if (err || !user) {
            res.status(404).json({ error: 'User not found' });
            return;
        }

        db.all(
            `SELECT * FROM hydration_logs 
             WHERE user_id = ? AND DATE(timestamp) = ? 
             ORDER BY timestamp DESC`,
            [user.id, today],
            (err, logs) => {
                if (err) {
                    res.status(500).json({ error: err.message });
                    return;
                }

                const totalIntake = logs.reduce((sum, log) => sum + log.amount, 0);
                
                res.json({
                    logs,
                    totalIntake,
                    dailyGoal: user.daily_goal,
                    remaining: Math.max(0, user.daily_goal - totalIntake),
                    percentage: Math.min(100, Math.round((totalIntake / user.daily_goal) * 100))
                });
            }
        );
    });
});

// Get weekly statistics
app.get('/api/hydration/:username/weekly', (req, res) => {
    db.get('SELECT * FROM users WHERE username = ?', [req.params.username], (err, user) => {
        if (err || !user) {
            res.status(404).json({ error: 'User not found' });
            return;
        }

        const sevenDaysAgo = new Date();
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

        db.all(
            `SELECT DATE(timestamp) as date, SUM(amount) as total 
             FROM hydration_logs 
             WHERE user_id = ? AND timestamp >= ? 
             GROUP BY DATE(timestamp) 
             ORDER BY date DESC`,
            [user.id, sevenDaysAgo.toISOString()],
            (err, results) => {
                if (err) {
                    res.status(500).json({ error: err.message });
                    return;
                }

                res.json({
                    weeklyData: results,
                    dailyGoal: user.daily_goal
                });
            }
        );
    });
});

// Get user achievements
app.get('/api/achievements/:username', (req, res) => {
    db.get('SELECT * FROM users WHERE username = ?', [req.params.username], (err, user) => {
        if (err || !user) {
            res.status(404).json({ error: 'User not found' });
            return;
        }

        db.all(
            'SELECT * FROM achievements WHERE user_id = ? ORDER BY achievement_date DESC LIMIT 10',
            [user.id],
            (err, achievements) => {
                if (err) {
                    res.status(500).json({ error: err.message });
                    return;
                }

                res.json(achievements);
            }
        );
    });
});

// Get user streak
app.get('/api/streak/:username', (req, res) => {
    db.get('SELECT * FROM users WHERE username = ?', [req.params.username], (err, user) => {
        if (err || !user) {
            res.status(404).json({ error: 'User not found' });
            return;
        }

        db.get(
            'SELECT * FROM streaks WHERE user_id = ?',
            [user.id],
            (err, streak) => {
                if (err) {
                    res.status(500).json({ error: err.message });
                    return;
                }

                res.json(streak || { current_streak: 0, longest_streak: 0 });
            }
        );
    });
});

// Weather API integration
app.get('/api/weather/:city', async (req, res) => {
    try {
        // Using Open-Meteo API (free, no API key required)
        const response = await axios.get(
            `https://api.open-meteo.com/v1/forecast?latitude=${req.params.lat}&longitude=${req.params.lon}&current=temperature`
        );
        
        const temperature = response.data.current.temperature;
        const hydrationAdjustment = temperature > 30 ? 500 : temperature > 25 ? 250 : 0;
        
        res.json({
            temperature,
            hydrationAdjustment,
            message: temperature > 30 ? 'Hot day! Drink extra water!' : 
                    temperature > 25 ? 'Warm day, stay hydrated!' : 
                    'Normal hydration needed'
        });
    } catch (error) {
        res.status(500).json({ error: 'Weather data unavailable' });
    }
});

// Reset daily data
app.post('/api/reset/:username', (req, res) => {
    const today = new Date().toISOString().split('T')[0];
    
    db.get('SELECT * FROM users WHERE username = ?', [req.params.username], (err, user) => {
        if (err || !user) {
            res.status(404).json({ error: 'User not found' });
            return;
        }

        db.run(
            `DELETE FROM hydration_logs 
             WHERE user_id = ? AND DATE(timestamp) = ?`,
            [user.id, today],
            (err) => {
                if (err) {
                    res.status(500).json({ error: err.message });
                } else {
                    res.json({ success: true });
                }
            }
        );
    });
});

// Helper functions
function updateStreak(userId, today) {
    db.get('SELECT * FROM streaks WHERE user_id = ?', [userId], (err, streak) => {
        if (err || !streak) {
            return;
        }

        if (streak.last_drink_date === today) {
            // Already logged today, no streak update needed
            return;
        }

        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const yesterdayStr = yesterday.toISOString().split('T')[0];

        if (streak.last_drink_date === yesterdayStr) {
            // Consecutive day, increment streak
            const newStreak = streak.current_streak + 1;
            const newLongest = Math.max(streak.longest_streak, newStreak);
            
            db.run(
                'UPDATE streaks SET current_streak = ?, longest_streak = ?, last_drink_date = ? WHERE user_id = ?',
                [newStreak, newLongest, today, userId]
            );
        } else if (streak.last_drink_date !== today) {
            // Streak broken or first day
            db.run(
                'UPDATE streaks SET current_streak = 1, last_drink_date = ? WHERE user_id = ?',
                [today, userId]
            );
        }
    });
}

function checkAchievements(userId, dailyGoal) {
    const today = new Date().toISOString().split('T')[0];
    
    db.get(
        `SELECT SUM(amount) as total FROM hydration_logs 
         WHERE user_id = ? AND DATE(timestamp) = ?`,
        [userId, today],
        (err, result) => {
            if (err || !result) return;

            const total = result.total || 0;

            // Check for daily goal achievement
            if (total >= dailyGoal) {
                db.get(
                    `SELECT * FROM achievements 
                     WHERE user_id = ? AND achievement_type = 'daily_goal' 
                     AND DATE(achievement_date) = ?`,
                    [userId, today],
                    (err, achievement) => {
                        if (!achievement) {
                            db.run(
                                'INSERT INTO achievements (user_id, achievement_type) VALUES (?, ?)',
                                [userId, 'daily_goal']
                            );
                        }
                    }
                );
            }

            // Check for milestone achievements
            const milestones = [1000, 2000, 3000, 4000];
            milestones.forEach(milestone => {
                if (total >= milestone) {
                    db.get(
                        `SELECT * FROM achievements 
                         WHERE user_id = ? AND achievement_type = ? 
                         AND DATE(achievement_date) = ?`,
                        [userId, `milestone_${milestone}`, today],
                        (err, achievement) => {
                            if (!achievement) {
                                db.run(
                                    'INSERT INTO achievements (user_id, achievement_type) VALUES (?, ?)',
                                    [userId, `milestone_${milestone}`]
                                );
                            }
                        }
                    );
                }
            });
        }
    );
}

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});

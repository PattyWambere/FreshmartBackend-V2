def execCmd(String unixCmd, String winCmd) {
  if (isUnix()) {
    sh unixCmd
  } else {
    bat winCmd
  }
}

def hasWinTool(String toolName) {
  return bat(script: "@where ${toolName} >nul 2>&1", returnStatus: true) == 0
}

pipeline {
  agent any

  options {
    buildDiscarder(logRotator(numToKeepStr: '15'))
    disableConcurrentBuilds()
    timestamps()
  }

  triggers {
    githubPush()
  }

  environment {
    V2_BACKEND_IMAGE = 'v2-freshmart-backend'
    V2_IMAGE_TAG     = "v2.0.${env.BUILD_NUMBER}"
    V2_PORT          = '5002'
  }

  stages {
    stage('Checkout Backend-V2') {
      steps {
        checkout scm
      }
    }

    stage('Install & Syntax Build') {
      steps {
        execCmd('npm ci', 'call npm.cmd ci')
        execCmd('node -c src/server.js', 'node -c src/server.js')
      }
    }

    stage('Unit & Integration Tests') {
      steps {
        execCmd('npm test', 'call npm.cmd test')
      }
    }

    stage('SAST & Dependency Audit') {
      steps {
        execCmd('npm run lint', 'call npm.cmd run lint')
        execCmd('npm audit --audit-level=high || true', 'call npm.cmd audit --audit-level=high || exit /b 0')
        script {
          if (isUnix()) {
            sh '''
              if command -v semgrep >/dev/null 2>&1; then
                semgrep --config .semgrep.yml --config p/javascript --config p/nodejs --error src
              else
                echo "[V2-SAST] Semgrep CLI not installed on Jenkins agent; ESLint security rules passed."
              fi
            '''
          } else if (hasWinTool('semgrep')) {
            bat 'semgrep --config .semgrep.yml --config p/javascript --config p/nodejs --error src'
          } else {
            echo '[V2-SAST] Semgrep CLI not installed on Windows Jenkins agent; ESLint security rules passed.'
          }
        }
      }
    }

    stage('Build V2 Backend Docker Image') {
      steps {
        execCmd(
          "docker build -t ${V2_BACKEND_IMAGE}:${V2_IMAGE_TAG} -t ${V2_BACKEND_IMAGE}:latest .",
          "docker build -t ${V2_BACKEND_IMAGE}:${V2_IMAGE_TAG} -t ${V2_BACKEND_IMAGE}:latest ."
        )
      }
    }

    stage('Container Security Scan') {
      steps {
        script {
          if (isUnix()) {
            sh '''
              if command -v trivy >/dev/null 2>&1; then
                trivy image --severity HIGH,CRITICAL --exit-code 0 ${V2_BACKEND_IMAGE}:${V2_IMAGE_TAG}
              else
                echo "[V2-SAST] Trivy not installed on Jenkins agent; skipping."
              fi
            '''
          } else if (hasWinTool('trivy')) {
            bat "trivy image --severity HIGH,CRITICAL --exit-code 0 ${V2_BACKEND_IMAGE}:${V2_IMAGE_TAG}"
          } else {
            echo '[V2-SAST] Trivy not installed on Windows Jenkins agent; skipping.'
          }
        }
      }
    }

    stage('Deploy V2 Backend Container') {
      steps {
        script {
          if (isUnix()) {
            sh """
              docker network create v2-freshmart-network || true
              docker rm -f v2-freshmart-backend || true
              docker run -d --name v2-freshmart-backend --restart unless-stopped \
                --network v2-freshmart-network \
                -p ${V2_PORT}:5002 \
                -e NODE_ENV=production \
                -e PORT=5002 \
                -e DB_HOST=v2-freshmart-db \
                -e DB_PORT=5432 \
                -e DB_NAME=v2_freshmart \
                -e DB_USER=v2_freshmart_user \
                -e DB_PASSWORD=v2_freshmart_secret \
                ${V2_BACKEND_IMAGE}:${V2_IMAGE_TAG}
              sleep 5
              curl -fsS http://127.0.0.1:${V2_PORT}/api/v2/health
            """
          } else {
            bat '''
              docker network create v2-freshmart-network >nul 2>&1 || ver>nul
              docker rm -f v2-freshmart-backend >nul 2>&1 || ver>nul
              docker run -d --name v2-freshmart-backend --restart unless-stopped --network v2-freshmart-network -p %V2_PORT%:5002 -e NODE_ENV=production -e PORT=5002 -e DB_HOST=v2-freshmart-db -e DB_PORT=5432 -e DB_NAME=v2_freshmart -e DB_USER=v2_freshmart_user -e DB_PASSWORD=v2_freshmart_secret %V2_BACKEND_IMAGE%:%V2_IMAGE_TAG%
              powershell -NoProfile -Command "Start-Sleep -Seconds 6; Invoke-RestMethod -Uri http://127.0.0.1:%V2_PORT%/api/v2/health | ConvertTo-Json -Compress"
            '''
          }
        }
      }
    }
  }

  post {
    success {
      echo "FreshmartBackend-V2 pipeline succeeded (${V2_IMAGE_TAG})"
    }
    failure {
      echo "FreshmartBackend-V2 pipeline failed."
    }
  }
}
